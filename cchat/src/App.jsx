 import {BrowserRouter as Router,Route, Routes} from "react-router-dom";
 import Join from "./component/Join/Join.jsx";
import "./App.css";
import Chat from "./component/Chat/Chat.jsx";

function App() {
  return (
    <>
    <Router>
      <Routes>
        <Route path="/" element={<Join/>}></Route>
        <Route path="/chat" element={<Chat/>}></Route>
      </Routes>
    </Router>
    </>
  )
}

export default App
