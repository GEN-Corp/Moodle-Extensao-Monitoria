# 🧩 Monitoria Online — Extensão de Navegador para Moodle (GEN Corp)

> **Adicione a aba Monitoria, sincronização Firebase e personalização visual diretamente no Moodle oficial do IFSP — sem precisar de acesso de Administrador no servidor**  
> **Instituto Federal de Educação, Ciência e Tecnologia de São Paulo (IFSP) — Campus Capivari**  
> **Disciplina:** Projeto de Software (`CPVPRJS`) • **Orientador:** Prof. Caio Hamamura • **Equipe:** GEN Corp  

[![Manifest V3](https://img.shields.io/badge/Chrome%20%7C%20Brave%20%7C%20Edge-Manifest%20V3-4285f4?style=for-the-badge&logo=googlechrome&logoColor=white)](https://github.com/GEN-Corp/Moodle-Extensao-Monitoria/releases/tag/v1.0.0-mvp)
[![Firebase](https://img.shields.io/badge/Firebase-Realtime%20Database-ffca28?style=for-the-badge&logo=firebase&logoColor=black)](https://firebase.google.com/)
[![Download](https://img.shields.io/badge/Download-v1.0.0--mvp%20(.zip)-198754?style=for-the-badge)](https://github.com/GEN-Corp/Moodle-Extensao-Monitoria/releases/latest)

---

## 💡 Por que uma Extensão de Navegador?

Em ambientes institucionais como o **EaD IFSP (`ead.cpv.ifsp.edu.br`)**, estudantes e professores não possuem acesso administrativo ao servidor para instalar plugins PHP. Esta extensão resolve esse bloqueio injetando a aba **Monitoria** diretamente ao lado de **Competências** na navegação da disciplina, mantendo 100% da interface oficial do Moodle intacta e sincronizando os dados em tempo real via **Firebase Realtime Database**.

> 🔗 **Versão para instalação no servidor Moodle (para Administradores):**  
> [GEN-Corp/Moodle-Plugin-Monitoria](https://github.com/GEN-Corp/Moodle-Plugin-Monitoria)

---

## 🏗️ Arquitetura (Bypass Seguro de CSP via Service Worker)

```mermaid
flowchart LR
    M["Página Moodle (ead.cpv.ifsp.edu.br)"] -->|"Content Script (content.js)"| UI["Aba Monitoria + Temas Visuais"]
    UI -->|"chrome.runtime.sendMessage"| SW["Service Worker MV3 (background.js)"]
    SW -->|"REST API (sem bloqueio de CSP/CORS)"| FB[("Firebase Realtime Database")]
    SW -->|"Fallback automático offline"| LS[("chrome.storage.local")]
```

---

## ✨ Funcionalidades por Perfil

| Funcionalidade | Estudante | Monitor | Professor |
| :--- | :---: | :---: | :---: |
| Aba **Monitoria** integrada ao curso (ao lado de *Competências*) | ✅ | ✅ | ✅ |
| **Agenda & Agendamentos** (Presencial, Google Meet e Híbrido) | ✅ | ✅ | ✅ |
| Enviar dúvidas (normais ou **Anônimo**) | ✅ | ✅ | ✅ |
| **Personalizar Moodle** (Padrão, IFSP Verde, Modo Escuro, Oceano) | ✅ | ✅ | ✅ |
| Responder dúvidas e publicar itens no **FAQ** | ❌ | ✅ | ✅ |
| **Pedir Apoio ao Professor (Escalar)** em dúvidas complexas | ❌ | ✅ | ❌ |
| **Chamada & Presença** (marcar *Presente* / *Falta*) | ❌ | ✅ | ✅ |
| **Gerenciar Monitores** (vincular / ativar / desativar) | ❌ | ❌ | ✅ |

---

## 🚀 Como Instalar no Navegador (3 Passos)

1. Baixe e extraia o arquivo **`moodle-monitoria-extension.zip`** da página de [**Releases (v1.0.0-mvp)**](https://github.com/GEN-Corp/Moodle-Extensao-Monitoria/releases/latest).
2. Abra a página de extensões do seu navegador:
   - **Brave:** `brave://extensions`
   - **Google Chrome:** `chrome://extensions`
   - **Microsoft Edge:** `edge://extensions`
3. Ative o **Modo do desenvolvedor** (canto superior direito), clique em **Carregar sem compactação** e selecione a pasta extraída.
4. Acesse qualquer disciplina no Moodle do IFSP (`https://ead.cpv.ifsp.edu.br/course/view.php?id=...`) e clique na aba **Monitoria**!

---

## ⚙️ Configuração pelo Popup da Extensão

Clicando no ícone da extensão na barra do navegador, você pode:
- Alternar o **Perfil de Acesso** (`Estudante`, `Monitor`, `Professor`) para demonstrações e testes.
- Escolher o **Tema Visual do Moodle** (`Padrão Moodle`, `IFSP Verde`, `Modo Escuro`, `Oceano`).
- Definir seu **Nome** (opcional) e a **URL do Firebase Realtime Database** (já pré-conectada por padrão ao projeto `monitoria-online-c177c`).

---

## 🧩 Estrutura dos Arquivos

```text
moodle-browser-extension/
├── manifest.json       # Configuração Manifest V3 e permissões
├── background.js       # Service Worker para comunicação segura com Firebase RTDB
├── content.js          # Injeção da aba Monitoria, RBAC, dúvidas anônimas e temas
├── styles.css          # Estilos nativos Moodle Boost + temas personalizáveis
├── popup.html          # Interface de configuração rápida da extensão
└── popup.js            # Persistência de perfil, tema e Firebase em chrome.storage.sync
```

---

## 👥 Equipe GEN Corp

- **Eduardo Gritti Medeiros Teixeira**
- **Gabriel Rodrigues da Rocha Forti**
- **Nicolas de Azevedo Andrade Santana**

*Desenvolvido com excelência por **NextCodeGen </>**.*
