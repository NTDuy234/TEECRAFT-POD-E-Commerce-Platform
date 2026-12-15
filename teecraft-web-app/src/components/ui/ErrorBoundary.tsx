import { Component, type ErrorInfo, type ReactNode } from "react";

type Props = { children: ReactNode };
type State = { hasError: boolean; message: string };

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: "" };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error?.message || "Đã xảy ra lỗi hiển thị ngoài ý muốn.",
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[TeeCraft ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <main
          style={{
            maxWidth: 560,
            margin: "72px auto",
            padding: 28,
            borderRadius: 16,
            border: "1px solid #e2e8f0",
            background: "#ffffff",
            textAlign: "center",
            fontFamily: "system-ui, -apple-system, sans-serif",
          }}
        >
          <p style={{ color: "#0f766e", fontWeight: 700, fontSize: 13, marginBottom: 8 }}>
            TEECRAFT RECOVERY
          </p>
          <h1 style={{ fontSize: 22, marginBottom: 10 }}>Trang vừa gặp sự cố nhỏ</h1>
          <p style={{ color: "#64748b", fontSize: 14, marginBottom: 20 }}>{this.state.message}</p>
          <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: "" });
                window.location.href = "/";
              }}
              style={{
                padding: "10px 18px",
                borderRadius: 999,
                border: "none",
                background: "#0d9488",
                color: "#fff",
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Về trang chủ TeeCraft
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                padding: "10px 18px",
                borderRadius: 999,
                border: "1px solid #cbd5e1",
                background: "#fff",
                color: "#0f172a",
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Tải lại trang
            </button>
          </div>
        </main>
      );
    }
    return this.props.children;
  }
}
