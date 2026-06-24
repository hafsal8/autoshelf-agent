# 🤖 AutoShelf Agent

An AI-powered autonomous purchasing agent that communicates with suppliers through WhatsApp, generates intelligent purchase orders, and manages inventory replenishment using Google Gemini AI.

---

# 🚀 Overview

AutoShelf Agent is the intelligent backend component of the AutoShelf AI ecosystem.

The agent continuously monitors AI-generated purchase orders from Firebase and automatically communicates with suppliers using WhatsApp. It can negotiate delivery dates, confirm delivery schedules, and maintain supplier conversations.

---

# ✨ Features

## 💬 WhatsApp Supplier Communication

* Automatic WhatsApp messaging.
* Supplier order requests.
* Delivery confirmation.
* Conversation management.

## 🤖 Gemini AI Integration

* AI-generated purchase orders.
* Intelligent reorder quantity calculation.
* Professional supplier communication.
* Human-like conversation generation.

## 🔥 Autonomous Purchasing Agent

* Monitors inventory orders.
* Sends purchase requests automatically.
* Tracks supplier responses.
* Updates order status.

## ☁ Firebase Integration

* Reads AI orders from Firebase.
* Updates delivery status.
* Stores supplier responses.
* Synchronizes with Flutter application.

---

# 🛠 Technology Stack

* Node.js
* Firebase Admin SDK
* Firebase Realtime Database
* Google Gemini AI
* Baileys WhatsApp API
* JavaScript

---

# 📂 System Architecture

```text
Flutter Application
        ↓
Firebase Realtime Database
        ↓
AutoShelf Agent
        ↓
Gemini AI
        ↓
WhatsApp Supplier Communication
        ↓
Supplier Response
        ↓
Firebase Updates
```

---

# 🔥 Workflow

1. User approves order.
2. AI generates purchase order.
3. Order is saved to Firebase.
4. AutoShelf Agent detects new order.
5. WhatsApp message is sent.
6. Supplier replies.
7. AI processes the response.
8. Delivery details are confirmed.
9. Flutter application receives updates.

---

# 📱 Agent Capabilities

✅ Generate purchase requests.

✅ Communicate with suppliers.

✅ Ask delivery dates.

✅ Confirm delivery times.

✅ Handle supplier responses.

✅ Update order status.

✅ Maintain conversation context.

---

# 📷 Screenshots

# 📷 System Demonstration

## AI Supplier Communication

The AutoShelf Agent autonomously communicates with suppliers through WhatsApp to confirm delivery schedules and manage purchase orders.

![AI Communication](communication.jpeg)

# 📦 Project Structure

```text
autoshelf-agent/
│
├── auth/
├── screenshots/
├── index.js
├── package.json
├── serviceAccountKey.json
└── README.md
```

---

# 🔐 Environment Setup

Create a `.env` file:

```env
GEMINI_API_KEY=YOUR_API_KEY
DEALER_NUMBER=919XXXXXXXXX
```

---

# ▶ Installation

```bash
npm install
```

Run the agent:

```bash
node index.js
```

---

# 🔗 Dependencies

```bash
npm install firebase-admin
npm install @whiskeysockets/baileys
npm install qrcode-terminal
npm install dotenv
```

---

# 🚀 Future Improvements

* Multi-supplier support.
* Supplier comparison.
* AI negotiation.
* Automatic supplier selection.
* Delivery tracking.
* Conversation memory.
* Predictive purchasing.
* Demand forecasting.

---

# 👨‍💻 Developer

**Muhammed Hafsal**

IoT Engineer • Embedded Systems Enthusiast • AI Applications Developer

---

# 📄 License

This project is developed for educational, research, and innovation purposes.

---

⭐ If you like this project, consider giving it a star on GitHub.
