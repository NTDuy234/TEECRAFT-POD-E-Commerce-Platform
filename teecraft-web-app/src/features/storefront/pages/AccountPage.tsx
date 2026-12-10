import { useState } from "react";
import type { Dispatch, SetStateAction } from "react";
import type { CustomerSession } from "../../../app/app.types";
import type { View } from "../../../app/navigation";
import { Icon } from "../../../components/ui/Icon";
import { ShopeeBuyerShell } from "../components/ShopeeBuyerShell";

export function Account({
  session,
  setSession,
  setView,
}: {
  session: CustomerSession;
  setSession: Dispatch<SetStateAction<CustomerSession>>;
  setView: (v: View) => void;
}) {
  const [authTab, setAuthTab] = useState<"login" | "register">("register");
  const [email, setEmail] = useState(session.email);
  const [phone, setPhone] = useState(session.phone);
  const [name, setName] = useState(session.name);
  const [password, setPassword] = useState("••••••••");
  const [consentNd13, setConsentNd13] = useState(true);
  const [authMsg, setAuthMsg] = useState("");

  const [newRecipient, setNewRecipient] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newStreet, setNewStreet] = useState("");
  const [newDistrict, setNewDistrict] = useState("Quận 1");
  const [newCity, setNewCity] = useState("TP. Hồ Chí Minh");

  const handleAuthSubmit = () => {
    if (!email.trim()) {
      setAuthMsg("Vui lòng nhập email tài khoản.");
      return;
    }
    if (authTab === "register" && !consentNd13) {
      setAuthMsg("Bạn cần tích đồng ý xử lý dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.");
      return;
    }
    setSession((prev) => ({
      ...prev,
      loggedIn: true,
      name: name.trim() || prev.name,
      email: email.trim(),
      phone: phone.trim() || prev.phone,
      consentNd13At: new Date().toLocaleString("vi-VN"),
    }));
    setAuthMsg(
      authTab === "register"
        ? "Đăng ký thành công và đã lưu xác nhận đồng thuận NĐ 13/2023."
        : "Đăng nhập thành công vào tài khoản khách hàng.",
    );
  };

  const handleAddAddress = () => {
    if (!newRecipient.trim() || !newPhone.trim() || !newStreet.trim()) return;
    setSession((prev) => ({
      ...prev,
      addresses: [
        ...prev.addresses,
        {
          id: `addr-${Date.now()}`,
          recipient: newRecipient.trim(),
          phone: newPhone.trim(),
          street: newStreet.trim(),
          district: newDistrict,
          city: newCity,
          isDefault: false,
        },
      ],
    }));
    setNewRecipient("");
    setNewPhone("");
    setNewStreet("");
  };

  return (
    <ShopeeBuyerShell activeView="account" setView={setView}>
      <div className="tc-sh-card-intro">
        <h1>Hồ sơ của tôi &amp; Sổ địa chỉ</h1>
        <span>
          Quản lý đăng nhập, xác nhận đồng thuận dữ liệu cá nhân (NĐ 13/2023) và địa chỉ giao hàng
          mặc định.
        </span>
      </div>

      <div className="tc-account-grid">
        <section className="admin-surface tc-account-card">
          <div className="tc-auth-tabs">
            <button
              className={authTab === "login" ? "active" : ""}
              onClick={() => {
                setAuthTab("login");
                setAuthMsg("");
              }}
            >
              Đăng nhập
            </button>
            <button
              className={authTab === "register" ? "active" : ""}
              onClick={() => {
                setAuthTab("register");
                setAuthMsg("");
              }}
            >
              Đăng ký thành viên
            </button>
          </div>

          <div className="form-grid" style={{ marginTop: "16px" }}>
            {authTab === "register" && (
              <>
                <label>
                  Họ và tên *
                  <input value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label>
                  Số điện thoại *
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} />
                </label>
              </>
            )}
            <label className="full">
              Email tài khoản *
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="full">
              Mật khẩu *
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
          </div>

          {authTab === "register" && (
            <label className="tc-policy-checkbox" style={{ marginTop: "14px" }}>
              <input
                type="checkbox"
                checked={consentNd13}
                onChange={(e) => setConsentNd13(e.target.checked)}
              />
              <span>
                Tôi đồng ý cho TeeCraft thu thập và xử lý dữ liệu cá nhân phục vụ đặt hàng, giao
                vận và bảo hành theo <b>Nghị định 13/2023/NĐ-CP</b>.
              </span>
            </label>
          )}

          {authMsg && (
            <div
              className={`tc-alert-banner ${authMsg.includes("cần") || authMsg.includes("Vui lòng") ? "danger" : "success"}`}
              style={{ marginTop: "12px" }}
            >
              <Icon name="check" size={16} />
              <span>{authMsg}</span>
            </div>
          )}

          <div className="tc-account-actions">
            <button
              className="add-main"
              disabled={authTab === "register" && !consentNd13}
              onClick={handleAuthSubmit}
            >
              {authTab === "register" ? "Tạo tài khoản TeeCraft" : "Đăng nhập ngay"}
            </button>
            <button className="outline" onClick={() => setView("my-orders")}>
              Xem Đơn hàng của tôi
            </button>
          </div>
          <small className="tc-consent-stamp">
            Trạng thái phiên: <b>{session.loggedIn ? "Đã đăng nhập" : "Chưa đăng nhập"}</b> · Đồng
            thuận NĐ 13/2023 lúc {session.consentNd13At}
          </small>
        </section>

        <section className="admin-surface tc-account-card">
          <div className="panel-head" style={{ marginBottom: "14px" }}>
            <div>
              <p>Giao hàng nhanh</p>
              <h2>Sổ địa chỉ nhận hàng ({session.addresses.length})</h2>
            </div>
          </div>

          <div className="tc-address-list">
            {session.addresses.map((addr) => (
              <article
                key={addr.id}
                className={`tc-address-item ${addr.isDefault ? "default" : ""}`}
              >
                <div>
                  <b>
                    {addr.recipient} {addr.isDefault && <em>Mặc định</em>}
                  </b>
                  <p>
                    {addr.street}, {addr.district}, {addr.city}
                  </p>
                  <small>SĐT: {addr.phone}</small>
                </div>
                {!addr.isDefault && (
                  <button
                    className="outline"
                    onClick={() =>
                      setSession((prev) => ({
                        ...prev,
                        addresses: prev.addresses.map((a) => ({
                          ...a,
                          isDefault: a.id === addr.id,
                        })),
                      }))
                    }
                  >
                    Đặt mặc định
                  </button>
                )}
              </article>
            ))}
          </div>

          <h3 style={{ marginTop: "18px", marginBottom: "10px", fontSize: "15px", fontWeight: 700 }}>
            Thêm địa chỉ mới
          </h3>
          <div className="form-grid">
            <label>
              Người nhận
              <input
                value={newRecipient}
                onChange={(e) => setNewRecipient(e.target.value)}
                placeholder="Nguyễn Minh Anh"
              />
            </label>
            <label>
              Số điện thoại
              <input
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="0903 421 886"
              />
            </label>
            <label className="full">
              Số nhà, đường, phường
              <input
                value={newStreet}
                onChange={(e) => setNewStreet(e.target.value)}
                placeholder="45 Lê Lợi, Phường Bến Nghé"
              />
            </label>
            <label>
              Quận / Huyện
              <input value={newDistrict} onChange={(e) => setNewDistrict(e.target.value)} />
            </label>
            <label>
              Tỉnh / Thành phố
              <input value={newCity} onChange={(e) => setNewCity(e.target.value)} />
            </label>
          </div>
          <button className="primary dark" style={{ marginTop: "12px" }} onClick={handleAddAddress}>
            <Icon name="plus" size={16} /> Lưu địa chỉ mới
          </button>
        </section>
      </div>
    </ShopeeBuyerShell>
  );
}
