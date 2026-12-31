import { io } from "socket.io-client";

const ENDPOINT = import.meta.env.VITE_API_URL || "http://localhost:8080";

export const createSocket = (token) => {
  return io(ENDPOINT, {
    auth: { token },
    autoConnect: false,
  });
};