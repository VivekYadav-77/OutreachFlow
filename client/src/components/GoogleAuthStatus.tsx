import { useState } from "react";
import { LogOut, RefreshCw } from "lucide-react";
import { useApi, api, API_URL } from "../api/client";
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

export function GoogleAuthStatus({ compact = false }: { compact?: boolean }) {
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
      <div
        className={`auth-status auth-status-action ${compact ? "auth-status-compact" : ""}`}
        title="Reconnect Google to grant Gmail read access"
      >
        <span className="email">{data.emailAddress ?? "Connected"}</span>
        <span className="badge auth-auth_required">Read access needed</span>
        {!compact && (
          <a className="button secondary" href={`${API_URL}/api/auth/google`}>
            Reconnect Google
          </a>
        )}
      </div>
    );
  }

  if (data?.status === "CONNECTED") {
    if (compact) {
      return (
        <div className="auth-status auth-status-compact" title={data.emailAddress || "Connected"}>
          <span className="email">{data.emailAddress ?? "Connected"}</span>
          <span className="badge success">Active</span>
        </div>
      );
    }

    return (
      <>
        <div className="auth-status" title={data.emailAddress || "Connected"}>
          <span className="email">{data.emailAddress ?? "Connected"}</span>
          <span className="badge success">Active</span>
        </div>
        <div className="auth-status-actions">
          <button
            type="button"
            className="button secondary"
            onClick={() => setIsSwitchModalOpen(true)}
          >
            <RefreshCw size={14} /> Switch Account
          </button>
          <button
            type="button"
            className="button danger-button"
            onClick={() => setIsDisconnectModalOpen(true)}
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

  const statusKey = (data?.status ?? "DISCONNECTED").toLowerCase();
  return (
    <div
      className={`auth-status auth-status-action ${compact ? "auth-status-compact" : ""}`}
      title={data?.lastAuthFailureReason ?? STATUS_LABELS[data?.status ?? "DISCONNECTED"]}
    >
      <span className={`badge auth-${statusKey}`}>
        {STATUS_LABELS[data?.status ?? "DISCONNECTED"]}
      </span>
      <a
        className="button secondary"
        style={compact ? { minHeight: 28, padding: "0 10px", fontSize: 12 } : undefined}
        href={`${API_URL}/api/auth/google`}
      >
        {data?.status === "AUTH_REQUIRED" ? "Reconnect Google" : "Connect Google"}
      </a>
    </div>
  );
}
