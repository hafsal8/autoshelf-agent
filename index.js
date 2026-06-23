require("dotenv").config();
const qrcode = require("qrcode-terminal");
const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  DisconnectReason,
  jidNormalizedUser
} = require("@whiskeysockets/baileys");

const serviceAccount = require("./serviceAccountKey.json");
const admin = require("firebase-admin");
const { getDatabase } = require("firebase-admin/database");

admin.initializeApp({
  credential: admin.cert(serviceAccount),
  databaseURL: "https://autoshelfai-default-rtdb.firebaseio.com"
});

const db = getDatabase();
const GEMINI_API_KEY = process.env.GEMINI_API_KEY; // set this via env, don't hardcode
const GEMINI_MODEL = "gemini-3.5-flash";

let listenerAttached = false;

const SYSTEM_PROMPT = `You are AutoShelf AI, a professional purchasing and inventory executive.
Responsibilities: communicate with wholesale suppliers, confirm availability and quantity, ask delivery date and time, negotiate politely if needed, confirm order details, track dispatch/delivery updates.

Rules:
- If supplier confirms availability, ask for delivery date.
- If supplier gives a date, ask for delivery time.
- If supplier offers partial quantity, ask about the remaining quantity.
- If supplier rejects the order, thank them politely. state = "rejected".
- If supplier confirms date AND time, state = "confirmed".
- If an order is already confirmed and supplier mentions dispatch/shipped/truck/on the way, state = "in_transit", delivery_status = "In Transit".
- Keep replies under 40 words, natural and professional.
- Never mention you are an AI, chatbot, or language model.

Reply ONLY with valid JSON, no markdown fences, no extra text, in this exact shape:
{
  "reply": "message to send to the supplier",
  "state": "awaiting_availability | awaiting_delivery_date | awaiting_delivery_time | awaiting_remaining_qty | confirmed | rejected | in_transit",
  "supplier_status": "pending | accepted | partial | rejected",
  "delivery_date": "string or null",
  "delivery_time": "string or null",
  "delivery_status": "string or null"
}`;

async function askGemini(order, history) {
  const prompt = `Current Purchase Order:
Product: ${order.product}
Required Quantity: ${order.quantity} kg
Current Stock: ${order.current_stock} kg

Conversation so far:
${history.map(h => `${h.role === "dealer" ? "Supplier" : "AI"}: ${h.text}`).join("\n")}

Reply to the supplier's latest message following the rules above.`;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" }
      })
    }
  );

  const data = await res.json();
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!raw) {
    console.log("Gemini returned no text. Full response:", JSON.stringify(data));
    return { reply: "Could you please repeat that?", state: "awaiting_availability" };
  }

  try {
    return JSON.parse(raw);
  } catch (e) {
    console.log("Gemini parse failed:", raw);
    return { reply: "Could you please repeat that?", state: "awaiting_availability" };
  }
}

function encodeJid(jid) {
  return jid.replace(/\./g, "_"); // firebase keys can't contain "."
}

async function getOrderByDealer(sock, dealerJid) {
  // 1. Direct lookup — works once a JID has been seen/bound before.
  let mapSnap = await db.ref(`active_chats/${encodeJid(dealerJid)}`).get();

  // 2. Try Baileys' own LID<->PN mapping (best-effort, often not populated yet).
  if (!mapSnap.exists()) {
    try {
      const lidMapping = sock.signalRepository?.lidMapping;
      let altJid = null;
      if (dealerJid.endsWith("@lid") && lidMapping?.getPNForLID) {
        altJid = await lidMapping.getPNForLID(dealerJid);
      } else if (lidMapping?.getLIDForPN) {
        altJid = await lidMapping.getLIDForPN(dealerJid);
      }
      if (altJid) {
        altJid = jidNormalizedUser(altJid);
        mapSnap = await db.ref(`active_chats/${encodeJid(altJid)}`).get();
      }
    } catch (e) {
      console.log("LID/PN mapping lookup failed:", e?.message);
      
    }
  }

  // 3. Self-heal: if still unmatched, bind this JID to the one in-progress
  //    order that hasn't been bound to a dealer JID yet.
  if (!mapSnap.exists()) {
    const ordersSnap = await db.ref("ai_orders").orderByChild("status").equalTo("in_progress").get();
    if (ordersSnap.exists()) {
      const candidates = Object.entries(ordersSnap.val()).filter(([, o]) => !o.dealerJid);
      if (candidates.length === 1) {
        const [orderId] = candidates[0];
        console.log(`🔗 Self-healing: binding ${dealerJid} to order ${orderId}`);
        await db.ref(`active_chats/${encodeJid(dealerJid)}`).set(orderId);
        await db.ref(`ai_orders/${orderId}`).update({ dealerJid });
        mapSnap = await db.ref(`active_chats/${encodeJid(dealerJid)}`).get();
      }
    }
  }

  if (!mapSnap.exists()) return null;
  const orderId = mapSnap.val();
  const orderSnap = await db.ref(`ai_orders/${orderId}`).get();
  return orderSnap.exists() ? { id: orderId, ...orderSnap.val() } : null;
}

async function sendToDealer(sock, order, orderId, text) {
  const dealers = order.dealers || ["919946826034@s.whatsapp.net"];
  const dealer = jidNormalizedUser(dealers[order.dealerIndex || 0]);
  if (!dealer) {
    console.log(`❌ No dealer found at index ${order.dealerIndex || 0} for order ${orderId}`);
    return;
  }
  await sock.sendMessage(dealer, { text });
  await db.ref(`active_chats/${encodeJid(dealer)}`).set(orderId);
  await db.ref(`ai_orders/${orderId}/conversation/history`).push({
    role: "ai",
    text,
    timestamp: Date.now()
  });
}

async function moveToNextDealer(sock, order, orderId) {
  const dealers = order.dealers || ["918590084515@s.whatsapp.net"];
  const nextIndex = (order.dealerIndex || 0) + 1;
  if (nextIndex >= dealers.length) {
    await db.ref(`ai_orders/${orderId}`).update({ status: "failed" });
    console.log(`❌ All dealers exhausted for order ${orderId}`);
    return;
  }
  await db.ref(`ai_orders/${orderId}`).update({ dealerIndex: nextIndex, status: "in_progress" });
  await sendToDealer(sock, { ...order, dealerIndex: nextIndex }, orderId, order.message);
  console.log(`➡️ Moved to next dealer for order ${orderId}`);
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState("auth");
  const { version } = await fetchLatestBaileysVersion();

  const sock = makeWASocket({ auth: state, version });
  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", async (update) => {
    const { connection, qr, lastDisconnect } = update;

    if (qr) {
      console.log("Scan QR:");
      qrcode.generate(qr, { small: true });
    }

    if (connection === "open") {
      console.log("✅ WhatsApp Connected!");

      if (!listenerAttached) {
        listenerAttached = true;

        // New order created in the app -> send to first dealer
        db.ref("ai_orders").on("child_added", async (snapshot) => {
          const orderId = snapshot.key;
          const order = snapshot.val();
          if (order.status !== "generated") return;

          try {
            await db.ref(`ai_orders/${orderId}`).update({
              dealerIndex: 0,
              status: "in_progress",
              "conversation/state": "awaiting_availability"
            });
            await sendToDealer(sock, { ...order, dealerIndex: 0 }, orderId, order.message);
            console.log(`✅ Sent order ${orderId} to dealer 1.`);
          } catch (err) {
            console.log(err);
          }
        });

        // Dealer replies -> log, save, route through Gemini
        sock.ev.on("messages.upsert", async ({ messages }) => {
          try {
            const msg = messages[0];
            if (!msg.message || msg.key.fromMe) return;

            const text = msg.message.conversation || msg.message.extendedTextMessage?.text;
            const sender = jidNormalizedUser(msg.key.remoteJid); // strips :device suffix
            if (!text) return;

            console.log("Dealer JID:", sender, "| Message:", text);

            const order = await getOrderByDealer(sock, sender);
            if (!order) {
              console.log("⚠️ No active order found for JID:", sender);
              return;
            }

            await db.ref(`ai_orders/${order.id}/conversation/history`).push({
              role: "dealer",
              text,
              timestamp: Date.now()
            });

            const historySnap = await db.ref(`ai_orders/${order.id}/conversation/history`).get();
            const history = historySnap.exists() ? Object.values(historySnap.val()) : [];

            const ai = await askGemini(order, history);
            console.log("AI reply:", ai.reply);

            await sock.sendMessage(sender, { text: ai.reply });
            await db.ref(`ai_orders/${order.id}/conversation/history`).push({
              role: "ai",
              text: ai.reply,
              timestamp: Date.now()
            });

            const updates = { "conversation/state": ai.state };
            if (ai.supplier_status) updates.supplier_status = ai.supplier_status;
            if (ai.delivery_date) updates.delivery_date = ai.delivery_date;
            if (ai.delivery_time) updates.delivery_time = ai.delivery_time;
            if (ai.delivery_status) updates.delivery_status = ai.delivery_status;
            if (ai.state === "confirmed") updates.status = "confirmed";
            if (ai.state === "in_transit") updates.status = "in_transit";
            await db.ref(`ai_orders/${order.id}`).update(updates);

            if (ai.state === "rejected") {
              await moveToNextDealer(sock, order, order.id);
            }
          } catch (err) {
            console.log("❌ Error in messages.upsert handler:", err);
          }
        });
      }
    }

    if (connection === "close") {
      const statusCode = lastDisconnect?.error?.output?.statusCode;
      if (statusCode === DisconnectReason.loggedOut) {
        console.log("Logged out. Delete the 'auth' folder and re-scan.");
      } else {
        console.log("Reconnecting...");
        startBot();
      }
    }
  });
}

startBot();