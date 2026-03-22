require("dotenv").config()
const express = require("express")
const cors = require("cors")
const { createClient } = require("@supabase/supabase-js")

const app = express()
app.use(cors())
app.use(express.json())

// Inicialização do Supabase
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY,
)

// --- 1. ENDPOINT: RECEBER ALERTA (Arduino/ESP32) ---
// Rota chamada quando o Elechouse V3 reconhece a palavra de segurança
app.post("/api/v1/emergency", async (req, res) => {
  const { vehicleId, lat, lng, speed } = req.body

  console.log(`🚨 [ALERTA] Veículo ${vehicleId} acionou emergência via VOZ.`)

  try {
    // Atualiza o status para emergency e define o tipo como 'voice'
    const { error: posError } = await supabase
      .from("posicoes_atuais")
      .update({
        status: "emergency",
        activationType: "voice",
        lat: lat || -8.8368, // Fallback para Luanda se não houver GPS
        lng: lng || 13.2344,
        speed: speed || 0,
        alertTimestamp: new Date(),
        updatedAt: new Date(),
      })
      .eq("vehicleId", vehicleId)

    if (posError) throw posError

    // Registra no histórico de alertas para o Lovable listar depois
    const { error: historyError } = await supabase
      .from("alert_history")
      .insert([
        {
          vehicleId,
          activationType: "voice",
          timestamp: new Date(),
          resolution: "pending",
        },
      ])

    if (historyError) throw historyError

    res
      .status(200)
      .json({
        success: true,
        message: "Protocolo de emergência propagado para o Lovable.",
      })
  } catch (err) {
    console.error("Erro ao processar emergência:", err.message)
    res.status(500).json({ error: "Falha interna no servidor" })
  }
})

// --- 2. ENDPOINT: CANCELAR ALERTA (Arduino/ESP32) ---
// Rota chamada quando você diz a palavra "Esquece"
app.post("/api/v1/safe", async (req, res) => {
  const { vehicleId } = req.body

  try {
    const { error } = await supabase
      .from("posicoes_atuais")
      .update({
        status: "safe",
        activationType: null,
        updatedAt: new Date(),
      })
      .eq("vehicleId", vehicleId)

    if (error) throw error

    console.log(`✅ [OK] Veículo ${vehicleId} retornou ao estado seguro.`)
    res
      .status(200)
      .json({ success: true, message: "Status resetado com sucesso." })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// --- 3. ENDPOINT DE TESTE: LISTAGEM ---
// Útil para você verificar se o Node está lendo os dados corretamente do Supabase
app.get("/api/v1/test/vehicles", async (req, res) => {
  try {
    const { data, error } = await supabase.from("posicoes_atuais").select("*")

    if (error) throw error

    res.status(200).json({
      total_veiculos: data.length,
      veiculos_em_emergencia: data.filter((v) => v.status === "emergency")
        .length,
      dados: data,
    })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Inicialização do Servidor
const PORT = process.env.PORT || 3000
app.listen(PORT, () => {
  console.log(`
    =========================================
    🚀 API DE SEGURANÇA VEICULAR ATIVA
    📡 Porta: ${PORT}
    🎯 Endpoints:
       - POST /api/v1/emergency (Acionar)
       - POST /api/v1/safe      (Cancelar)
       - GET  /api/v1/test/vehicles (Listar)
    =========================================
    `)
})
