require("dotenv").config();
const http = require("http");
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const { Server } = require("socket.io");

const User = require("./models/User");
const Room = require("./models/Room");
const Message = require("./models/Message");
const verifyToken = require("./middleware/auth");

const app = express();
app.use(express.json());
app.use(cors({ origin: process.env.CLIENT_URL, credentials: true }));

// Connecting MongoDB
mongoose
  .connect(process.env.MONGO_URL)
  .then(() => console.log("MongoDB Connected"))
  .catch((err) => console.log("MongoDB Error:", err));

// AUTHORIZATION ROUTES (SIGNUP)
app.post("/api/auth/register", async (req, res) => {
  try {
    const { name, email, password } = req.body;
    const exists = await User.findOne({ email });
    if (exists) return res.status(400).json({ error: "Email already exists" });

    const hashedPassword = await bcrypt.hash(password, 10);
    const user = await User.create({ name, email, password: hashedPassword });

    const token = jwt.sign(
      { userId: user._id, name: user.name },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    res
      .status(201)
      .json({ token, user: { _id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// LOGIN
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email });
    if (!user) return res.status(400).json({ error: "Invalid Credentials" });

    const isMatch = await bcrypt.compare(password, user.password);
    if (!isMatch) return res.status(400).json({ error: "Invalid Credentials" });

    const token = jwt.sign(
      { userId: user._id, name: user.name },
      process.env.JWT_SECRET,
      { expiresIn: "7d" }
    );
    // FIX: _id instead of id
    res.json({ token, user: { _id: user._id, name: user.name, email: user.email } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// User list — FIX: added verifyToken
app.get("/api/users", verifyToken, async (req, res) => {
  try {
    const users = await User.find({ _id: { $ne: req.user.userId } }).select(
      "name email"
    );
    res.json(users);
  } catch (err) {
    console.log("GET /api/users error:",err);
    res.status(500).json({ error: "Failed to fetch Users" });
  }
});

// Create or find DM
app.post("/api/rooms/dm", verifyToken, async (req, res) => {
  const { targetUserId } = req.body;
  let room = await Room.findOne({
    isGroup: false,
    members: { $all: [req.user.userId, targetUserId], $size: 2 },
  }).populate("members", "name email");

  if (!room) {
    room = await Room.create({
      isGroup: false,
      members: [req.user.userId, targetUserId],
    });
    room = await room.populate("members", "name email");
  }
  res.json(room);
});

// Find all chats — FIX: .sort() moved inside Mongoose query
app.get("/api/rooms", verifyToken, async (req, res) => {
  const rooms = await Room.find({ members: req.user.userId })
    .populate("members", "name email")
    .sort({ updatedAt: -1 });
  res.json(rooms);
});

// Get message history — FIX: req.query instead of req.body
app.get("/api/messages/:roomId", verifyToken, async (req, res) => {
  const { limit = 20, before } = req.query;
  const query = { roomId: req.params.roomId };
  if (before) {
    query.createdAt = { $lt: new Date(before) };
  }

  const messages = await Message.find(query)
    .populate("sender", "name")
    .sort({ createdAt: -1 })
    .limit(Number(limit));

  res.json(messages.reverse());
});

// Socket connection
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: process.env.CLIENT_URL,
    methods: ["GET", "POST"],
    credentials: true,
  },
  connectionStateRecovery: {},
});

// Middleware for Socket.IO
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  if (!token) return next(new Error("Authentication error: Token missing"));

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    socket.user = decoded;
    next();
  } catch (err) {
    next(new Error("Authentication error: Invalid token"));
  }
});

// Online Users Tracking: Map<userId, Set<socketId>>
const onlineUsers = new Map();

const broadcastOnlineUsers = () => {
  io.emit("onlineUsers", Array.from(onlineUsers.keys()));
};

io.on("connection", (socket) => {
  const userId = socket.user.userId;
  console.log(`Connected : ${socket.user.name} (${socket.id})`);

  if (!onlineUsers.has(userId)) {
    onlineUsers.set(userId, new Set());
  }
  onlineUsers.get(userId).add(socket.id);
  broadcastOnlineUsers();

  // Private room join — FIX: socket.join instead of socketjoin
  socket.on("joinRoom", (roomId) => {
    socket.join(roomId);
    console.log(`${socket.user.name} joined room ${roomId}`);
  });

  // Send message (save to db -> emit the msg -> callback)
  socket.on("sendMessage", async ({ roomId, text }, callback) => {
    try {
      const msg = await Message.create({
        roomId,
        sender: userId,
        text,
        status: "sent",
        seenBy: [userId],
      });

      const populatedMsg = await msg.populate("sender", "name");
      io.to(roomId).emit("receiveMessage", populatedMsg);

      if (callback) {
        callback({ ok: true, message: populatedMsg });
      }
    } catch (err) {
      if (callback) {
        console.log("sendMessage failed:",callback?.error);
        callback({ ok: false, error: err.message });
      }
    }
  });

  // Typing indicator
  socket.on("typing", (roomId) => {
    socket.to(roomId).emit("userTyping", { userId, name: socket.user.name });
  });

  socket.on("stopTyping", (roomId) => {
    socket.to(roomId).emit("userStopTyping", { userId });
  });

  // Msg read
  socket.on("markRead", async ({ roomId }) => {
    await Message.updateMany(
      { roomId, sender: { $ne: userId }, seenBy: { $ne: userId } },
      { $addToSet: { seenBy: userId }, $set: { status: "read" } }
    );
    io.to(roomId).emit("messagesRead", { roomId, readBy: userId });
  });

  socket.on("disconnect", () => {
    const sockets = onlineUsers.get(userId);
    if (sockets) {
      sockets.delete(socket.id);
      if (sockets.size === 0) onlineUsers.delete(userId);
    }
    broadcastOnlineUsers();
    console.log(`Disconnected: ${socket.user.name}`);
  });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => console.log(`Server running on port ${PORT}`));