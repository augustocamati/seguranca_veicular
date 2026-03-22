#include <SoftwareSerial.h>
#include "VoiceRecognitionV3.h"

// Definição dos pinos e comandos
VR myVR(2, 3);    // RX (Pino 2), TX (Pino 3)
uint8_t buf[64];

#define comandoOn  (0)
#define comandoOff (1)

// --- Funções de Ação ---
void ligarLed() {
  digitalWrite(LED_BUILTIN, HIGH);
  Serial.println(">>> LED Ligado!");
}

void desligarLed() {
  digitalWrite(LED_BUILTIN, LOW);
  Serial.println(">>> LED Desligado!");
}

// --- Função de Configuração do Módulo ---
void configurarModuloVoz() {
  myVR.begin(9600);
  
  if (myVR.clear() == 0) {
    Serial.println("Modulo VR limpo.");
  } else {
    Serial.println("Erro: Modulo nao encontrado. Verifique as conexoes.");
    return;
  }

  // Carrega os registros treinados 0 e 1
  if (myVR.load((uint8_t)comandoOn) >= 0) {
    Serial.println("Comando 'ON' carregado.");
  }
  
  if (myVR.load((uint8_t)comandoOff) >= 0) {
    Serial.println("Comando 'OFF' carregado.");
  }
}

// --- Função de Processamento da Voz ---
void processarComandoVoz() {
  int ret = myVR.recognize(buf, 50); // Tenta reconhecer um comando
  
  if (ret > 0) {
    switch (buf[1]) {
      case comandoOn:
        ligarLed();
        break;
      case comandoOff:
        desligarLed();
        break;
      default:
        Serial.print("Comando desconhecido recebido.");
        break;
    }
  }
}

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(115200);
  
  // Chama a função de setup do módulo
  configurarModuloVoz();
}

void loop() {
  // Chama a função de leitura e execução
  processarComandoVoz();
}