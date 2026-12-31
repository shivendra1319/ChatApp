import "./Join.css";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";

const API = import.meta.env.VITE_API_URL || "http://localhost:8080";

const Join = () => {
  const [isLogin, setIsLogin] = useState(true);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      const url = isLogin ? `${API}/api/auth/login` : `${API}/api/auth/register`;
      const payload = isLogin ? { email, password } : { name, email, password };
      const { data } = await axios.post(url, payload);

      localStorage.setItem("token", data.token);
      localStorage.setItem("user", JSON.stringify(data.user));
      navigate("/chat");
    } catch (err) {
      alert(err.response?.data?.error || "Something went wrong!!");
    }
  };

  return (
    <div className="JoinPage">
      <form className="JoinContainer" onSubmit={handleSubmit}>
        <h1>{isLogin ? "LOGIN" : "SIGNUP"}</h1>
        {!isLogin && (
          <input
            placeholder="Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        )}
        <input
          placeholder="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          placeholder="Password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <button type="submit" className="joinBtn">
          {isLogin ? "LOGIN" : "CREATE ACCOUNT"}
        </button>
        <p
          onClick={() => setIsLogin(!isLogin)}
          style={{ cursor: "pointer", marginTop: "10px" }}
        >
          {isLogin ? "New user? Register" : "Already have an account? Login"}
        </p>
      </form>
    </div>
  );
};

export default Join;