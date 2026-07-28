import React, { useState } from "react";
import { LogOut, RefreshCw } from "lucide-react";
import { useApi, api } from "../api/client";
import { API_URL } from "../api/client";
import type { AuthStatus } from "../types";
import { ConfirmModal } from "./ConfirmModal";
import { useToast } from "../context/ToastContext";

const STATUS_LABELS: Record<AuthStatus["status"], string> = {
  CONNECTED: "Connected",
  AUTH_REQUIRED: "Authentication Required",
  CONNECTING: "Connecting",
  DISCONNECTED: "Disconnected",
  ERROR: "Error"
};

export function GoogleAuthStatus() {
  const { data, loading, mutate } = useApi<AuthStatus>("/api/auth/status");
  const toast = useToast();
  const [isDisconnectModalOpen, setIsDisconnectModalOpen] = useState(false);
  const [isSwitchModalOpen, setIsSwitchModalOpen] = useState(false);

  const handleSwitchAccount = () => {
    window.location.href = `${API_URL}/api/auth/switch`;
  };

  const handleDisconnect = async () => {
    try {
      await api("/api/auth/logout", { method: "POST" });
      toast.success("Google account disconnected");
      mutate();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to disconnect");
    } finally {
      setIsDisconnectModalOpen(false);
    }
  };

  if (loading) return null;

  if (data?.status === "CONNECTED" && data.readScopeGranted === false) {
    return (
      <div className="auth-status auth-status-action" title="Reconnect Google to grant Gmail read access">
        <span className="email">{data.emailAddress ?? "Connected"}</span>
        <span className="badge auth-required">Read access needed</span>
        <a className="button secondary" href={`${API_URL}/api/auth/google`}>
          Reconnect Google
        </a>
      </div>
    );
  }

  if (data?.status === "CONNECTED") {
    return (
      <>
        <div className="auth-status" title={data.emailAddress || "Connected"}>
          <span className="email">{data.emailAddress ?? "Connected"}</span>
          <span className="badge success">Active</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "8px", marginTop: "12px" }}>
          <button 
            className="button secondary" 
            onClick={() => setIsSwitchModalOpen(true)} 
            style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", fontSize: "0.85rem", padding: "6px" }}
          >
            <RefreshCw size={14} /> Switch Account
          </button>
          <button 
            className="button danger" 
            onClick={() => setIsDisconnectModalOpen(true)} 
            style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "center", gap: "6px", fontSize: "0.85rem", padding: "6px" }}
          >
            <LogOut size={14} /> Disconnect
          </button>
        </div>
        
        <ConfirmModal
          isOpen={isSwitchModalOpen}
          title="Switch Google Account"
          message="Are you sure you want to switch your Google account? Your active campaigns will be paused momentarily until you finish reconnecting."
          confirmText="Switch Account"
          cancelText="Cancel"
          isDestructive={false}
          onConfirm={handleSwitchAccount}
          onCancel={() => setIsSwitchModalOpen(false)}
        />

        <ConfirmModal
          isOpen={isDisconnectModalOpen}
          title="Disconnect Google Account"
          message="Are you sure you want to disconnect? This will permanently remove your connection and pause all active campaigns and email sending."
          confirmText="Disconnect"
          cancelText="Cancel"
          isDestructive={true}
          onConfirm={handleDisconnect}
          onCancel={() => setIsDisconnectModalOpen(false)}
        />
      </>
    );
  }

  return (
    <div className="auth-status auth-status-action" title={data?.lastAuthFailureReason ?? STATUS_LABELS[data?.status ?? "DISCONNECTED"]}>
      <span className={`badge auth-${(data?.status ?? "DISCONNECTED").toLowerCase()}`}>
        {STATUS_LABELS[data?.status ?? "DISCONNECTED"]}
      </span>
      <a className="button secondary" href={`${API_URL}/api/auth/google`}>
        {data?.status === "AUTH_REQUIRED" ? "Reconnect Google" : "Connect Google"}
      </a>
    </div>
  );
}
