    import React from "react";
    import ReactDOM from "react-dom/client";
    import { GoogleOAuthProvider } from "@react-oauth/google";
    import "./index.css";
    import App from "./App.jsx";

    const GOOGLE_CLIENT_ID =
    import.meta.env.VITE_GOOGLE_CLIENT_ID ||
    "687991798354-5jebl95ocbt5o6uoh6phsrqvo25mr9ul.apps.googleusercontent.com";

    ReactDOM.createRoot(document.getElementById("root")).render(
    <React.StrictMode>
        <GoogleOAuthProvider clientId={GOOGLE_CLIENT_ID}>
        <App />
        </GoogleOAuthProvider>
    </React.StrictMode>
    );