"use strict";

const contacts = [
    {
        id: "alex",
        name: "Alex Johnson",
        initial: "A",
        avatarClass: "",
        status: "Online",
        online: true,
        unread: 0,
        pendingReplies: 0,
        messages: [
            { from: "them", text: "Hey! How are you doing?", time: "10:30 AM" },
            { from: "me", text: "I'm doing great! How about you?", time: "10:31 AM" },
            { from: "them", text: "Are you working on the CSS positioning project?", time: "10:32 AM" }
        ]
    },
    {
        id: "sarah",
        name: "Sarah Williams",
        initial: "S",
        avatarClass: "purple",
        status: "Last seen recently",
        online: false,
        unread: 1,
        pendingReplies: 0,
        messages: [
            { from: "them", text: "Hi! Did you finish the UI design?", time: "11:15 AM" },
            { from: "me", text: "Almost done. I am testing the interactions now.", time: "11:18 AM" }
        ]
    },
    {
        id: "john",
        name: "John Smith",
        initial: "J",
        avatarClass: "orange",
        status: "Online",
        online: true,
        unread: 0,
        pendingReplies: 0,
        messages: [
            { from: "them", text: "Thanks for sharing the project files!", time: "12:10 PM" },
            { from: "me", text: "You're welcome!", time: "12:15 PM" }
        ]
    }
];

const contactList = document.getElementById("contactList");
const contactSearch = document.getElementById("contactSearch");
const contactCount = document.getElementById("contactCount");
const noContacts = document.getElementById("noContacts");
const chatAvatar = document.getElementById("chatAvatar");
const chatName = document.getElementById("chatName");
const chatStatus = document.getElementById("chatStatus");
const onlineIndicator = document.getElementById("onlineIndicator");
const messagesContainer = document.getElementById("messages");
const messageList = document.getElementById("messageList");
const messageInput = document.getElementById("messageInput");
const chatForm = document.getElementById("chatForm");
const typingIndicator = document.getElementById("typingIndicator");
const typingName = document.getElementById("typingName");
const clearChatButton = document.getElementById("clearChatButton");

let activeContactId = "alex";

// A queue keeps replies for each contact in the correct order.
const requestQueues = new Map();
const chatVersions = new Map();
const activeControllers = new Map();

function getActiveContact() {
    return contacts.find(contact => contact.id === activeContactId);
}

function getCurrentTime() {
    return new Intl.DateTimeFormat([], {
        hour: "numeric",
        minute: "2-digit"
    }).format(new Date());
}

function getLatestMessage(contact) {
    return contact.messages[contact.messages.length - 1];
}

function renderContacts(filterText = "") {
    const query = filterText.trim().toLowerCase();
    const visibleContacts = contacts.filter(contact =>
        contact.name.toLowerCase().includes(query)
    );

    contactList.replaceChildren();
    contactCount.textContent = String(visibleContacts.length);
    noContacts.hidden = visibleContacts.length > 0;

    visibleContacts.forEach(contact => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `contact${contact.id === activeContactId ? " active" : ""}`;
        button.setAttribute("aria-pressed", String(contact.id === activeContactId));

        const avatar = document.createElement("span");
        avatar.className = `contact-avatar ${contact.avatarClass}`.trim();
        avatar.textContent = contact.initial;

        const copy = document.createElement("span");
        copy.className = "contact-copy";

        const name = document.createElement("span");
        name.className = "contact-name";
        name.textContent = contact.name;

        const preview = document.createElement("span");
        preview.className = "contact-preview";
        const latest = getLatestMessage(contact);
        preview.textContent = latest
            ? `${latest.from === "me" ? "You: " : ""}${latest.text}`
            : "No messages yet";

        copy.append(name, preview);
        button.append(avatar, copy);

        if (contact.unread > 0 && contact.id !== activeContactId) {
            const unread = document.createElement("span");
            unread.className = "unread-count";
            unread.textContent = String(contact.unread);
            button.append(unread);
        }

        button.addEventListener("click", () => selectContact(contact.id));
        contactList.append(button);
    });
}

function selectContact(contactId) {
    const selected = contacts.find(contact => contact.id === contactId);
    if (!selected) return;

    activeContactId = contactId;
    selected.unread = 0;
    renderContacts(contactSearch.value);
    renderConversation();
    messageInput.placeholder = `Message ${selected.name.split(" ")[0]}...`;
    messageInput.focus();
}

function renderConversation() {
    const contact = getActiveContact();
    if (!contact) return;

    chatAvatar.textContent = contact.initial;
    chatAvatar.className = `chat-avatar ${contact.avatarClass}`.trim();
    chatName.textContent = contact.name;
    chatStatus.textContent = contact.status;
    chatStatus.classList.toggle("offline", !contact.online);
    onlineIndicator.classList.toggle("offline", !contact.online);
    onlineIndicator.setAttribute("aria-label", contact.online ? "Online" : "Offline");

    messageList.replaceChildren();

    if (contact.messages.length === 0) {
        const empty = document.createElement("p");
        empty.className = "empty-chat";
        empty.textContent = `Start a conversation with ${contact.name}.`;
        messageList.append(empty);
    }

    contact.messages.forEach(message => {
        const row = document.createElement("div");
        row.className = `message-row ${message.from === "me" ? "sent" : "received"}`;

        if (message.from === "them") {
            const avatar = document.createElement("span");
            avatar.className = `message-mini-avatar ${contact.avatarClass}`.trim();
            avatar.textContent = contact.initial;
            row.append(avatar);
        }

        const bubble = document.createElement("div");
        bubble.className = "bubble";

        const text = document.createElement("span");
        text.textContent = message.text;

        const time = document.createElement("span");
        time.className = "message-time";
        time.textContent = message.time;

        bubble.append(text, time);
        row.append(bubble);
        messageList.append(row);
    });

    typingIndicator.hidden = contact.pendingReplies === 0;
    typingName.textContent = `${contact.name.split(" ")[0]} is typing...`;
    scrollToLatest();
}

function scrollToLatest() {
    requestAnimationFrame(() => {
        messagesContainer.scrollTop = messagesContainer.scrollHeight;
    });
}

function addMessage(contact, text, sender) {
    contact.messages.push({
        from: sender,
        text,
        time: getCurrentTime()
    });

    renderContacts(contactSearch.value);
    if (contact.id === activeContactId) {
        renderConversation();
    }
}

/** Send this contact's conversation to the local backend, which calls Groq. */
function scheduleReply(contact) {
    const contactId = contact.id;
    const version = chatVersions.get(contactId) || 0;

    contact.pendingReplies += 1;
    if (contactId === activeContactId) {
        renderConversation();
    }

    const previousRequest = requestQueues.get(contactId) || Promise.resolve();

    const currentRequest = previousRequest
        .catch(() => {
            // Keep the queue running even if a previous request failed.
        })
        .then(async () => {
            if ((chatVersions.get(contactId) || 0) !== version) return;

            // Build the history when this request reaches the front of the queue.
            const conversation = contact.messages.slice(-20).map(message => ({
                role: message.from === "me" ? "user" : "assistant",
                content: message.text
            }));

            const controller = new AbortController();
            activeControllers.set(contactId, controller);

            try {
                const response = await fetch("/api/chat", {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                        contactName: contact.name,
                        messages: conversation
                    }),
                    signal: controller.signal
                });

                const data = await response.json().catch(() => ({}));

                if (!response.ok) {
                    throw new Error(data.error || `Request failed (${response.status}).`);
                }

                if (typeof data.reply !== "string" || !data.reply.trim()) {
                    throw new Error("The AI service returned an empty response.");
                }

                if ((chatVersions.get(contactId) || 0) !== version) return;

                contact.messages.push({
                    from: "them",
                    text: data.reply.trim(),
                    time: getCurrentTime()
                });

                if (contactId !== activeContactId) {
                    contact.unread += 1;
                }
            } finally {
                if (activeControllers.get(contactId) === controller) {
                    activeControllers.delete(contactId);
                }
            }
        })
        .catch(error => {
            if ((chatVersions.get(contactId) || 0) !== version) return;

            console.error("Groq chat request failed:", error);
            contact.messages.push({
                from: "them",
                text: `I couldn't get an AI response. ${error.message || "Check your server and Groq API key."}`,
                time: getCurrentTime()
            });

            if (contactId !== activeContactId) {
                contact.unread += 1;
            }
        })
        .finally(() => {
            if ((chatVersions.get(contactId) || 0) === version) {
                contact.pendingReplies = Math.max(0, contact.pendingReplies - 1);

                if (contactId === activeContactId) {
                    renderConversation();
                }

                renderContacts(contactSearch.value);
            }

            if (requestQueues.get(contactId) === currentRequest) {
                requestQueues.delete(contactId);
            }
        });

    requestQueues.set(contactId, currentRequest);
}

chatForm.addEventListener("submit", event => {
    event.preventDefault();

    const text = messageInput.value.trim();
    if (!text) return;

    const contact = getActiveContact();
    if (!contact) return;

    addMessage(contact, text, "me");
    messageInput.value = "";
    messageInput.focus();
    scheduleReply(contact);
});

contactSearch.addEventListener("input", () => {
    renderContacts(contactSearch.value);
});

clearChatButton.addEventListener("click", () => {
    const contact = getActiveContact();
    if (!contact) return;

    const confirmed = window.confirm(`Clear the conversation with ${contact.name}?`);
    if (!confirmed) return;

    // Invalidate queued responses and cancel the current request, if any.
    chatVersions.set(contact.id, (chatVersions.get(contact.id) || 0) + 1);
    activeControllers.get(contact.id)?.abort();
    contact.pendingReplies = 0;
    contact.messages = [];
    contact.unread = 0;

    renderConversation();
    renderContacts(contactSearch.value);
});

renderContacts();
renderConversation();
messageInput.placeholder = "Message Alex...";
