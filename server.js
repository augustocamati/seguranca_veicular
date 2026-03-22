require("dotenv").config()
const express = require("express")
const cors = require("cors")
const { createClient } = require("@supabase/supabase-js")

const app = express()
app.use(cors())
app.use(express.json())

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY, // Use a SERVICE_ROLE key para bypass de RLS
)

// --- FUNÇÃO AUXILIAR: BUSCAR ENDEREÇO EM LUANDA ---
async function fetchAddress(lat, lng) {
  try {
    // Usando Nominatim (OpenStreetMap) - Gratuito
    const url = `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
    const response = await axios.get(url, {
      headers: { 'User-Agent': 'SegurancaVeicularAngola' }
    })
    return response.data.display_name || "Endereço desconhecido"
  } catch (error) {
    console.error("Erro ao buscar endereço:", error.message)
    return "Luanda, Angola" // Fallback caso falhe a internet
  }
}

// --- 1. RECEBER ALERTA DE EMERGÊNCIA (ESP32 / Elechouse V3) ---
app.post("/api/v1/emergency", async (req, res) => {
  const { vehicle_id, lat, lng, speed } = req.body

  // Se vier lat/lng, buscamos o endereço na hora
  const address = (lat && lng) ? await fetchAddress(lat, lng) : "Localização não capturada"

  console.log(`🚨 [ALERTA] Veículo ${vehicle_id} acionou emergência via VOZ.`)

  try {
    const { error: posError } = await supabase
      .from("posicoes_atuais")
      .update({
        status: "emergency",
        activation_type: "voice",
        lat: lat || -8.8368,
        lng: lng || 13.2344,
        address: address,
        speed: speed || 0,
        alert_timestamp: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("vehicle_id", vehicle_id)

    if (posError) throw posError

    // Buscar dados do veículo para o histórico
    const { data: veiculo } = await supabase
      .from("veiculos")
      .select("driver_name")
      .eq("id", vehicle_id)
      .single()

    const { data: posicao } = await supabase
      .from("posicoes_atuais")
      .select("address")
      .eq("vehicle_id", vehicle_id)
      .single()

    const { error: historyError } = await supabase
      .from("alert_history")
      .insert([
        {
          vehicle_id,
          activation_type: "voice",
          address: posicao?.address || "",
          timestamp: new Date().toISOString(),
          resolution: "pending",
        },
      ])

    if (historyError) throw historyError

    res.status(200).json({
      success: true,
      message: "Protocolo de emergência propagado com sucesso.",
    })
  } catch (err) {
    console.error("Erro ao processar emergência:", err.message)
    res.status(500).json({ error: "Falha interna no servidor" })
  }
})

// --- 2. ACIONAR EMERGÊNCIA VIA BOTÃO (ESP32 botão físico) ---
app.post("/api/v1/emergency/button", async (req, res) => {
  const { vehicle_id, lat, lng, speed } = req.body
// Se vier lat/lng, buscamos o endereço na hora
  const address = (lat && lng) ? await fetchAddress(lat, lng) : "Localização não capturada"

  console.log(`🚨 [ALERTA] Veículo ${vehicle_id} acionou emergência via BOTÃO.`)

  try {
    const { error: posError } = await supabase
      .from("posicoes_atuais")
      .update({
        status: "emergency",
        activation_type: "button",
        lat: lat || -8.8368,
        lng: lng || 13.2344,
        address: address,
        speed: speed || 0,
        alert_timestamp: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("vehicle_id", vehicle_id)

    if (posError) throw posError

    const { data: posicao } = await supabase
      .from("posicoes_atuais")
      .select("address")
      .eq("vehicle_id", vehicle_id)
      .single()

    const { error: historyError } = await supabase
      .from("alert_history")
      .insert([
        {
          vehicle_id,
          activation_type: "button",
          address: posicao?.address || "",
          timestamp: new Date().toISOString(),
          resolution: "pending",
        },
      ])

    if (historyError) throw historyError

    res.status(200).json({
      success: true,
      message: "Emergência via botão registrada.",
    })
  } catch (err) {
    console.error("Erro:", err.message)
    res.status(500).json({ error: err.message })
  }
})

// --- 3. CANCELAR ALERTA (ESP32 - palavra "Esquece") ---
app.post("/api/v1/safe", async (req, res) => {
  const { vehicle_id } = req.body

  try {
    const { error } = await supabase
      .from("posicoes_atuais")
      .update({
        status: "safe",
        activation_type: null,
        alert_timestamp: null,
        updated_at: new Date().toISOString(),
      })
      .eq("vehicle_id", vehicle_id)

    if (error) throw error

    console.log(`✅ [OK] Veículo ${vehicle_id} retornou ao estado seguro.`)
    res.status(200).json({ success: true, message: "Status resetado." })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})


// --- 4. ATUALIZAR POSIÇÃO GPS (ESP32 envia periodicamente) ---
app.post("/api/v1/position", async (req, res) => {
  const { vehicle_id, lat, lng, speed, heading } = req.body

  const address = await fetchAddress(lat, lng)
  try {
    const { error } = await supabase.from("posicoes_atuais").upsert(
      {
        vehicle_id,
        lat,
        lng,
        speed: speed || 0,
        heading: heading || 0,
        address: address || "",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "vehicle_id" },
    )

    if (error) throw error

    res.status(200).json({ success: true })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// --- 5. REGISTRAR VEÍCULO ---
app.post("/api/v1/vehicles", async (req, res) => {
  const { id, plate, model, chassis_id, driver_name, image_url } = req.body

  try {
    const { error: vError } = await supabase
      .from("veiculos")
      .insert([{ id, plate, model, chassis_id, driver_name, image_url }])

    if (vError) throw vError

    // Criar entrada na tabela de posições
    const { error: pError } = await supabase
      .from("posicoes_atuais")
      .insert([{ vehicle_id: id, status: "offline" }])

    if (pError) throw pError

    res.status(201).json({ success: true, message: "Veículo registrado." })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// --- 6. LISTAR VEÍCULOS COM POSIÇÃO ---
app.get("/api/v1/vehicles", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("posicoes_atuais")
      .select("*, veiculos(*)")

    if (error) throw error

    res.status(200).json({
      total: data.length,
      em_emergencia: data.filter((v) => v.status === "emergency").length,
      dados: data,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// --- 7. HISTÓRICO DE ALERTAS ---
app.get("/api/v1/alerts", async (req, res) => {
  try {
    const { data, error } = await supabase
      .from("alert_history")
      .select("*, veiculos:vehicle_id(driver_name, plate, model)")
      .order("timestamp", { ascending: false })
      .limit(50)

    if (error) throw error

    res.status(200).json({ total: data.length, alertas: data })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Inicialização
const PORT = process.env.PORT || 3000
app.listen(PORT, "0.0.0.0", () => {
  console.log(`
  =========================================
  🚀 API DE SEGURANÇA VEICULAR ATIVA
  📡 Porta: ${PORT}
  🎯 Endpoints:
     POST /api/v1/emergency        (Voz)
     POST /api/v1/emergency/button (Botão)
     POST /api/v1/safe             (Cancelar)
     POST /api/v1/position         (GPS)
     POST /api/v1/vehicles         (Registrar)
     GET  /api/v1/vehicles         (Listar)
     GET  /api/v1/alerts           (Histórico)
  =========================================
  `)
})
