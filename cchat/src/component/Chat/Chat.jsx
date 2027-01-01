import { useEffect, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { createSocket } from "../../socket.js";
import "./Chat.css";

const API = import.meta.env.VITE_API_URL || "http://localhost:8080";

const Chat = () => {
  const navigate = useNavigate();
  const token = localStorage.getItem("token");
  const currentUser = JSON.parse(localStorage.getItem("user") || "null");

  const [socket, setSocket] = useState(null);
  const [users, setUsers] = useState([]);
  const [onlineUsers, setOnlineUsers] = useState([]);
  const [activeRoom, setActiveRoom] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messageInput, setMessageInput] = useState("");
  const [typingUser, setTypingUser] = useState("");
  const [privateCurrUser,setPrivateCurrUser]=useState("");

  const typingTimeoutRef = useRef(null);
  const bottomRef = useRef(null);
  const activeRoomRef = useRef(null);

  useEffect(() => {
    activeRoomRef.current = activeRoom;
  }, [activeRoom]);

  // 1. Auth guard & Socket init
  useEffect(() => {
    if (!token || !currentUser) {
      navigate("/");
      return;
    }

    const s = createSocket(token);
    s.connect();
    setSocket(s);

    // Fetch users list
    axios
      .get(`${API}/api/users`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => setUsers(res.data));

    s.on("connect", () => {
      // Reconnect recovery: agar koi room open tha toh auto re-join karo
      if (activeRoomRef.current) {
        s.emit("joinRoom", activeRoomRef.current._id);
      }
    });

    s.on("onlineUsers", (list) => setOnlineUsers(list));

    s.on("receiveMessage", (msg) => {
      if (activeRoomRef.current && msg.roomId === activeRoomRef.current._id) {
        setMessages((prev) => [...prev, msg]);
        if (msg.sender._id !== currentUser._id) {
          s.emit("markRead", { roomId: msg.roomId });
        }
      }
    });

    s.on("userTyping", ({ name }) => setTypingUser(`${name} is typing...`));
    s.on("userStopTyping", () => setTypingUser(""));

    s.on("messagesRead", ({ roomId }) => {
      if (activeRoomRef.current?._id === roomId) {
        setMessages((prev) => prev.map((m) => ({ ...m, status: "read" })));
      }
    });

    return () => {
      s.disconnect();
      s.removeAllListeners();
    };
  }, []);

  // 2. Open Private 1-on-1 Room
  const openPrivateChat = async (targetUser) => {
    const { data: room } = await axios.post(
      `${API}/api/rooms/dm`,
      { targetUserId: targetUser._id },
      { headers: { Authorization: `Bearer ${token}` } }
    );
    setActiveRoom(room);
    socket.emit("joinRoom", room._id);
    setPrivateCurrUser(targetUser.name);

    // Load history from MongoDB
    const { data: history } = await axios.get(`${API}/api/messages/${room._id}?limit=20`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    setMessages(history);
    socket.emit("markRead", { roomId: room._id });
  };

  // 3. Send message with ACK callback
  const send = () => {
    if (!messageInput.trim() || !activeRoom || !socket) return;
    socket.emit("stopTyping", activeRoom._id);
    socket.emit("sendMessage", { roomId: activeRoom._id, text: messageInput }, (ack) => {
      if (!ack?.ok) alert("Message failed to send!");
    });
    setMessageInput("");
  };

  // 4. Debounced Typing Indicator
  const handleTyping = (e) => {
    setMessageInput(e.target.value);
    if (!activeRoom || !socket) return;

    socket.emit("typing", activeRoom._id);
    clearTimeout(typingTimeoutRef.current);
    typingTimeoutRef.current = setTimeout(() => {
      socket.emit("stopTyping", activeRoom._id);
    }, 1000);
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  return (
    <div className="chatPage" style={{ display: "flex", gap: "16px" }}>
      {/* Left Sidebar: Users & Online Green Dots */}
      <div style={{ width: "240px", borderRight: "1px solid #444", padding: "12px" }}>
        <h3>Chats ({currentUser?.name})</h3>
        {users.map((u) => {
          const isOnline = onlineUsers.includes(u._id);
          return (
            <div
              key={u._id}
              onClick={() => openPrivateChat(u)}
              style={{ cursor: "pointer", padding: "8px", display: "flex", alignItems: "center", gap: "8px" }}
            >
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  background: isOnline ? "#22c55e" : "#6b7280",
                }}
              />
              {u.name}
            </div>
          );
        })}
      </div>

      {/* Right Side: Active Chat Window */}
      <div className="chatContainer" style={{ flex: 1 }}>
        <div className="header">
          <div className="nameBox">
            {activeRoom ? privateCurrUser : "Select a user to start chatting"}
            {typingUser && <small style={{ marginLeft: "12px", color: "#22c55e" }}>{typingUser}</small>}
          </div>
        </div>

        <div className="chatBox">
          {messages.map((item) => {
            const isMe = item.sender._id === currentUser._id;
            return (
              <div key={item._id} className={`msgRow ${isMe ? "right" : "left"}`}>
                <div className={`msgBox ${isMe ? "myMsg" : "otherMsg"}`}>
                  <strong>{isMe ? "You" : item.sender.name}:</strong> {item.text}
                  {isMe && (
                    <span style={{ fontSize: "10px", marginLeft: "8px" }}>
                      {item.status === "read" ? "✓✓" : "✓"}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          <div ref={bottomRef} />
        </div>

        <div className="inputBox">
          <input
            type="text"
            placeholder="Type Message..."
            value={messageInput}
            onChange={handleTyping}
            onKeyDown={(e) => e.key === "Enter" && send()}
            disabled={!activeRoom}
          />
          <button onClick={send} className="chatBtn" disabled={!activeRoom}>
            Send
          </button>
        </div>
      </div>
    </div>
  );
};

export default Chat;