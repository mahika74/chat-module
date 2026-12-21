"use strict";

const express = require("express");
const path = require("path");
require("dotenv").config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || "127.0.0.1";
const GROQ_API_URL = "https://api.groq.com/openai/v1/chat/completions";
const GROQ_MODEL = process.env.GROQ_MODEL || "llama-3.3-70b-versatile";

app.disable("x-powered-by");
app.use(express.json({ limit: "20kb" }));

// Serve only the three frontend files. The .env file and server code are not public.
app.get("/", (_req, res) => {
    res.sendFile(path.join(__dirname, "index.html"));
});

app.get("/style.css", (_req, res) => {
    res.sendFile(path.join(__dirname, "style.css"));
});

app.get("/script.js", (_req, res) => {
    res.sendFile(path.join(__dirname, "script.js"));
});

app.get("/favicon.ico", (_req, res) => res.status(204).end());

app.get("/api/health", (_req, res) => {
    res.json({
        status: "ok",
        groqKeyConfigured: Boolean(process.env.GROQ_API_KEY),
        model: GROQ_MODEL
    });
});

app.post("/api/chat", async (req, res) => {
    const apiKey = process.env.GROQ_API_KEY;

    if (!apiKey) {
        return res.status(500).json({
            error: "Groq API key is missing. Create a .env file and add GROQ_API_KEY."
        });
    }

    const { contactName, messages } = req.body || {};

    if (
        typeof contactName !== "string" ||
        contactName.trim().length === 0 ||
        !Array.isArray(messages) ||
        messages.length === 0 ||
        messages.length > 20
    ) {
        return res.status(400).json({ error: "Invalid chat request." });
    }

    const cleanMessages = [];
    let totalCharacters = 0;

    for (const message of messages) {
        if (
            !message ||
            !["user", "assistant"].includes(message.role) ||
            typeof message.content !== "string"
        ) {
            return res.status(400).json({ error: "Invalid message format." });
        }

        const content = message.content.trim();
        if (!content || content.length > 2000) {
            return res.status(400).json({ error: "A message is empty or too long." });
        }

        totalCharacters += content.length;
        cleanMessages.push({ role: message.role, content });
    }

    if (totalCharacters > 12000 || cleanMessages[cleanMessages.length - 1].role !== "user") {
        return res.status(400).json({ error: "Conversation is too large or does not end with a user message." });
    }

    const safeContactName = contactName.trim().slice(0, 60);
    const requestMessages = [
        {
            role: "system",
            content: `You are an AI chat companion in a chat application. The selected conversation is labelled "${safeContactName}". Respond in a friendly, natural, helpful way. Keep ordinary replies concise. Use the supplied conversation history for context. Do not claim to be a real person; you are an AI assistant.`
        },
        ...cleanMessages
    ];

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 45000);

    try {
        const groqResponse = await fetch(GROQ_API_URL, {
            method: "POST",
            headers: {
                "Authorization": `Bearer ${apiKey}`,
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                model: GROQ_MODEL,
                messages: requestMessages,
                temperature: 0.7,
                max_completion_tokens: 500
            }),
            signal: controller.signal
        });

        const data = await groqResponse.json().catch(() => ({}));

        if (!groqResponse.ok) {
            const providerMessage = data.error?.message || "Unknown Groq API error";
            console.error(`Groq API returned ${groqResponse.status}: ${providerMessage}`);

            if (groqResponse.status === 401 || groqResponse.status === 403) {
                return res.status(502).json({
                    error: "Groq rejected the API key. Check the GROQ_API_KEY value in your .env file."
                });
            }

            if (groqResponse.status === 429) {
                return res.status(502).json({
                    error: "Groq rate limit reached. Wait a little and try again."
                });
            }

            return res.status(502).json({
                error: "Groq could not complete the request. Check the server terminal for details."
            });
        }

        const reply = data.choices?.[0]?.message?.content;
        if (typeof reply !== "string" || !reply.trim()) {
            console.error("Groq returned an empty or unexpected response.");
            return res.status(502).json({ error: "Groq returned an empty response." });
        }

        return res.json({ reply: reply.trim() });
    } catch (error) {
        if (error.name === "AbortError") {
            return res.status(504).json({ error: "Groq request timed out. Please try again." });
        }

        console.error("Groq connection error:", error.message);
        return res.status(502).json({
            error: "Could not connect to Groq. Check your internet connection and try again."
        });
    } finally {
        clearTimeout(timeout);
    }
});

app.use((error, _req, res, _next) => {
    if (error instanceof SyntaxError && "body" in error) {
        return res.status(400).json({ error: "The request body must contain valid JSON." });
    }

    console.error("Server error:", error);
    return res.status(500).json({ error: "An unexpected server error occurred." });
});

app.listen(PORT, HOST, () => {
    console.log("========================================");
    console.log("ChatBox with Groq AI is running");
    console.log(`Open: http://localhost:${PORT}`);
    console.log(`Model: ${GROQ_MODEL}`);
    console.log(`Groq API key: ${process.env.GROQ_API_KEY ? "configured" : "MISSING - add it to .env"}`);
    console.log("========================================");
});
