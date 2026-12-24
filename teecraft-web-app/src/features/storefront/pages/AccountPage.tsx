import { useState } from "react";
import type { CustomerAddress, CustomerSession } from "../../../app/app.types";
import type { Role, View } from "../../../app/navigation";
import { Icon } from "../../../components/ui/Icon";
import { VIETNAM_PROVINCES, getDistrictSuggestions } from "../../../data/vietnamLocations";
import {
  canRoleAccessPortal,
  forgotPasswordApi,
  resetPasswordApi,
  roleToPortal,
  type ApiAuthUser,
} from "../../../services/api.client";
import { ShopeeBuyerShell } from "../components/ShopeeBuyerShell";

const DEMO_ACCOUNTS = [
  { label: "Khách hàng (Nguyễn Minh Anh)", email: "minhanh@example.com", role: "CUSTOMER" },
  { label: "Nhà thiết kế (Linh Nguyễn)", email: "linh.nguyen@studio.vn", role: "DESIGNER" },
  { label: "Quản trị viên (Admin)", email: "admin@teecraft.vn", role: "ADMIN" },
  { label: "Vận hành / Xưởng (Ops)", email: "ops@teecraft.vn", role: "OPS" },
] as const;

export function Account({
  session,
  authUser,
  onLogin,
  onRegister,
  onLogout,
  onUpdateProfile,
  onChangePassword,
  onSendEmailVerifyOtp,
  onConfirmEmailVerifyOtp,
  onAddAddress,
  onUpdateAddress,
  onDeleteAddress,
  onSetDefaultAddress,
  setRole,
  setView,
  authPromptMessage,
}: {
  session: CustomerSession;
  authUser: ApiAuthUser | null;
  onLogin: (
    email: string,
    password: string,
  ) => Promise<{ ok: boolean; error?: string; redirectPortal?: Role }>;
  onRegister: (input: {
    email: string;
    phone?: string;
    fullName: string;
    password: string;
    consentNd13: boolean;
    roleCode?: "CUSTOMER" | "DESIGNER";
  }) => Promise<{ ok: boolean; error?: string }>;
  onLogout: () => void;
  onUpdateProfile?: (input: {
    fullName: string;
    phone?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onChangePassword?: (input: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onSendEmailVerifyOtp?: () => Promise<{
    ok: boolean;
    alreadyVerified?: boolean;
    maskedEmail?: string;
    error?: string;
  }>;
  onConfirmEmailVerifyOtp?: (otp: string) => Promise<{ ok: boolean; error?: string }>;
  onAddAddress: (addr: {
    recipient: string;
    phone: string;
    street: string;
    ward?: string;
    district: string;
    city: string;
    isDefault?: boolean;
  }) => Promise<void>;
  onUpdateAddress?: (
    addressId: string,
    addr: {
      recipient: string;
      phone: string;
      street: string;
      ward?: string;
      district: string;
      city: string;
      isDefault?: boolean;
    },
  ) => Promise<void>;
  onDeleteAddress?: (addressId: string) => Promise<void>;
  onSetDefaultAddress: (addressId: string) => Promise<void>;
  setRole: (role: Role) => void;
  setView: (v: View) => void;
  authPromptMessage?: string;
}) {
  const [authTab, setAuthTab] = useState<"login" | "register" | "forgot">("login");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [registerRole, setRegisterRole] = useState<"CUSTOMER" | "DESIGNER">("CUSTOMER");
  const [consentNd13, setConsentNd13] = useState(true);
  const [authMsg, setAuthMsg] = useState("");
  const [authIsError, setAuthIsError] = useState(false);
  const [loading, setLoading] = useState(false);

  // Forgot password state
  const [fpStep, setFpStep] = useState<"email" | "reset">("email");
  const [fpEmail, setFpEmail] = useState("");
  const [fpOtp, setFpOtp] = useState("");
  const [fpNewPass, setFpNewPass] = useState("");

  // Authenticated profile edit & verification
  const [editProfileOpen, setEditProfileOpen] = useState(false);
  const [profileName, setProfileName] = useState(session.name);
  const [profilePhone, setProfilePhone] = useState(session.phone);
  const [profileMsg, setProfileMsg] = useState("");
  const [profileIsError, setProfileIsError] = useState(false);

  const [verifyOtpOpen, setVerifyOtpOpen] = useState(false);
  const [verifyOtpCode, setVerifyOtpCode] = useState("");
  const [verifyMsg, setVerifyMsg] = useState("");
  const [verifyIsError, setVerifyIsError] = useState(false);

  const [changePassOpen, setChangePassOpen] = useState(false);
  const [curPass, setCurPass] = useState("");
  const [newPass, setNewPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [passMsg, setPassMsg] = useState("");
  const [passIsError, setPassIsError] = useState(false);

  // Address form (Add or Edit)
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [newRecipient, setNewRecipient] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newStreet, setNewStreet] = useState("");
  const [newWard, setNewWard] = useState("");
  const [newDistrict, setNewDistrict] = useState("Quận 1");
  const [newCity, setNewCity] = useState("TP. Hồ Chí Minh");
  const [addrMsg, setAddrMsg] = useState("");
  const [addrIsError, setAddrIsError] = useState(false);

  const districtSuggestions = getDistrictSuggestions(newCity);

  const handleAuthSubmit = async () => {
    setAuthMsg("");
    setAuthIsError(false);

    if (authTab === "forgot") {
      if (!fpEmail.trim() || !fpEmail.includes("@")) {
        setAuthIsError(true);
        setAuthMsg("Vui lòng nhập email đã đăng ký tài khoản.");
        return;
      }
      setLoading(true);
      try {
        if (fpStep === "email") {
          const res = await forgotPasswordApi(fpEmail.trim());
          setAuthIsError(false);
          setAuthMsg(res.message || `Đã gửi mã OTP đặt lại mật khẩu tới ${res.maskedEmail}.`);
          setFpStep("reset");
        } else {
          if (fpOtp.length !== 6) {
            setAuthIsError(true);
            setAuthMsg("Vui lòng nhập đủ 6 chữ số OTP.");
            return;
          }
          if (fpNewPass.length < 6) {
            setAuthIsError(true);
            setAuthMsg("Mật khẩu mới cần tối thiểu 6 ký tự.");
            return;
          }
          await resetPasswordApi({ email: fpEmail.trim(), otp: fpOtp, newPassword: fpNewPass });
          setAuthIsError(false);
          setAuthMsg("Đặt lại mật khẩu thành công! Vui lòng đăng nhập bằng mật khẩu mới.");
          setEmail(fpEmail.trim());
          setPassword("");
          setFpOtp("");
          setFpNewPass("");
          setFpStep("email");
          setAuthTab("login");
        }
      } catch (err) {
        setAuthIsError(true);
        setAuthMsg(err instanceof Error ? err.message : "Không thể xử lý yêu cầu đặt lại mật khẩu.");
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!email.trim() || !password) {
      setAuthIsError(true);
      setAuthMsg("Vui lòng nhập đầy đủ email và mật khẩu.");
      return;
    }
    if (authTab === "register") {
      if (name.trim().length < 2) {
        setAuthIsError(true);
        setAuthMsg("Vui lòng nhập họ và tên (tối thiểu 2 ký tự).");
        return;
      }
      if (password.length < 6) {
        setAuthIsError(true);
        setAuthMsg("Mật khẩu cần tối thiểu 6 ký tự.");
        return;
      }
      if (!consentNd13) {
        setAuthIsError(true);
        setAuthMsg("Bạn cần đồng ý chính sách xử lý dữ liệu cá nhân theo Nghị định 13/2023/NĐ-CP.");
        return;
      }
    }

    setLoading(true);
    try {
      if (authTab === "login") {
        const res = await onLogin(email, password);
        if (!res.ok) {
          setAuthIsError(true);
          setAuthMsg(res.error || "Đăng nhập không thành công.");
        } else {
          setAuthIsError(false);
          setAuthMsg("Đăng nhập thành công.");
        }
      } else {
        const res = await onRegister({
          email: email.trim(),
          phone: phone.trim() || undefined,
          fullName: name.trim(),
          password,
          consentNd13,
          roleCode: registerRole,
        });
        if (!res.ok) {
          setAuthIsError(true);
          setAuthMsg(res.error || "Đăng ký tài khoản thất bại.");
        } else {
          setAuthIsError(false);
          setAuthMsg("Tạo tài khoản và đồng thuận NĐ 13/2023 thành công.");
        }
      }
    } finally {
      setLoading(false);
    }
  };

  const handleSaveProfile = async () => {
    setProfileMsg("");
    setProfileIsError(false);
    if (!onUpdateProfile) return;
    if (profileName.trim().length < 2) {
      setProfileIsError(true);
      setProfileMsg("Họ và tên cần tối thiểu 2 ký tự.");
      return;
    }
    const res = await onUpdateProfile({
      fullName: profileName.trim(),
      phone: profilePhone.trim() || undefined,
    });
    if (!res.ok) {
      setProfileIsError(true);
      setProfileMsg(res.error || "Không thể cập nhật hồ sơ.");
      return;
    }
    setProfileIsError(false);
    setProfileMsg("Đã lưu thay đổi thông tin hồ sơ.");
    setEditProfileOpen(false);
  };

  const handleSendEmailOtp = async () => {
    setVerifyMsg("");
    setVerifyIsError(false);
    if (!onSendEmailVerifyOtp) return;
    const res = await onSendEmailVerifyOtp();
    if (!res.ok) {
      setVerifyIsError(true);
      setVerifyMsg(res.error || "Không thể gửi OTP xác thực.");
      return;
    }
    if (res.alreadyVerified) {
      setVerifyIsError(false);
      setVerifyMsg("Email này đã được xác thực trước đó.");
      return;
    }
    setVerifyOtpOpen(true);
    setVerifyIsError(false);
    setVerifyMsg(`Đã gửi OTP 6 số tới ${res.maskedEmail || session.email}.`);
  };

  const handleConfirmEmailOtp = async () => {
    setVerifyMsg("");
    setVerifyIsError(false);
    if (!onConfirmEmailVerifyOtp) return;
    if (verifyOtpCode.length !== 6) {
      setVerifyIsError(true);
      setVerifyMsg("Vui lòng nhập đủ 6 chữ số OTP.");
      return;
    }
    const res = await onConfirmEmailVerifyOtp(verifyOtpCode);
    if (!res.ok) {
      setVerifyIsError(true);
      setVerifyMsg(res.error || "Mã OTP không hợp lệ.");
      return;
    }
    setVerifyOtpOpen(false);
    setVerifyOtpCode("");
    setVerifyIsError(false);
    setVerifyMsg("Xác thực email tài khoản thành công!");
  };

  const handleChangePass = async () => {
    setPassMsg("");
    setPassIsError(false);
    if (!onChangePassword) return;
    if (!curPass || newPass.length < 6) {
      setPassIsError(true);
      setPassMsg("Vui lòng nhập mật khẩu hiện tại và mật khẩu mới tối thiểu 6 ký tự.");
      return;
    }
    if (newPass !== confirmPass) {
      setPassIsError(true);
      setPassMsg("Mật khẩu mới nhập lại chưa khớp.");
      return;
    }
    const res = await onChangePassword({ currentPassword: curPass, newPassword: newPass });
    if (!res.ok) {
      setPassIsError(true);
      setPassMsg(res.error || "Đổi mật khẩu thất bại.");
      return;
    }
    setCurPass("");
    setNewPass("");
    setConfirmPass("");
    setPassIsError(false);
    setPassMsg("Đã đổi mật khẩu thành công.");
    setChangePassOpen(false);
  };

  const startEditAddress = (addr: CustomerAddress) => {
    setEditingAddrId(addr.id);
    setNewRecipient(addr.recipient);
    setNewPhone(addr.phone);
    setNewStreet(addr.street);
    setNewWard(addr.ward || "");
    setNewDistrict(addr.district);
    setNewCity(addr.city);
    setAddrMsg("");
    setAddrIsError(false);
  };

  const resetAddressForm = () => {
    setEditingAddrId(null);
    setNewRecipient("");
    setNewPhone("");
    setNewStreet("");
    setNewWard("");
    setNewCity("TP. Hồ Chí Minh");
    setNewDistrict("Quận 1");
  };

  const handleSubmitAddress = async () => {
    setAddrMsg("");
    setAddrIsError(false);
    if (newRecipient.trim().length < 2 || !newPhone.trim() || newStreet.trim().length < 3) {
      setAddrIsError(true);
      setAddrMsg("Vui lòng nhập đầy đủ tên người nhận (>= 2 ký tự), số điện thoại và địa chỉ.");
      return;
    }
    if (newPhone.replace(/\D/g, "").length < 8) {
      setAddrIsError(true);
      setAddrMsg("Số điện thoại nhận hàng cần ít nhất 8 chữ số.");
      return;
    }
    if (newDistrict.trim().length < 2) {
      setAddrIsError(true);
      setAddrMsg("Vui lòng nhập hoặc chọn Quận / Huyện.");
      return;
    }
    try {
      const payload = {
        recipient: newRecipient.trim(),
        phone: newPhone.trim(),
        street: newStreet.trim(),
        ward: newWard.trim() || undefined,
        district: newDistrict.trim(),
        city: newCity,
      };
      if (editingAddrId && onUpdateAddress) {
        await onUpdateAddress(editingAddrId, payload);
        resetAddressForm();
        setAddrIsError(false);
        setAddrMsg("Đã cập nhật địa chỉ nhận hàng.");
      } else {
        await onAddAddress({ ...payload, isDefault: session.addresses.length === 0 });
        resetAddressForm();
        setAddrIsError(false);
        setAddrMsg("Đã lưu địa chỉ mới vào cơ sở dữ liệu.");
      }
      window.setTimeout(() => setAddrMsg(""), 3000);
    } catch (err) {
      setAddrIsError(true);
      setAddrMsg(err instanceof Error ? err.message : "Không thể lưu địa chỉ.");
    }
  };

  const handleDeleteAddr = async (addressId: string) => {
    if (!onDeleteAddress) return;
    setAddrMsg("");
    setAddrIsError(false);
    try {
      await onDeleteAddress(addressId);
      if (editingAddrId === addressId) resetAddressForm();
      setAddrMsg("Đã xóa địa chỉ khỏi sổ địa chỉ.");
      window.setTimeout(() => setAddrMsg(""), 2500);
    } catch (err) {
      setAddrIsError(true);
      setAddrMsg(err instanceof Error ? err.message : "Không thể xóa địa chỉ.");
    }
  };

  const staffPortal = authUser ? roleToPortal(authUser.role) : "store";
  const isStaff = staffPortal !== "store" && canRoleAccessPortal(staffPortal, authUser?.role);

  if (!session.loggedIn) {
    return (
      <div style={{ maxWidth: 560, margin: "40px auto 64px", padding: "0 20px" }}>
        <div className="tc-sh-card-intro" style={{ textAlign: "center", marginBottom: 20 }}>
          <h1>Đăng nhập / Tạo tài khoản TeeCraft</h1>
          <span>
            Đăng nhập để mua hàng, lưu giỏ hàng và quản lý đơn mua của bạn.
          </span>
        </div>

        {authPromptMessage && (
          <div className="tc-alert-banner info" style={{ marginBottom: 16 }}>
            <Icon name="lock" size={16} />
            <span>{authPromptMessage}</span>
          </div>
        )}

        <form
          className="admin-surface tc-account-card"
          style={{ width: "100%", margin: "0 auto", boxSizing: "border-box" }}
          onSubmit={(e) => {
            e.preventDefault();
            void handleAuthSubmit();
          }}
        >
          <div className="tc-auth-tabs">
            <button
              type="button"
              className={authTab === "login" ? "active" : ""}
              onClick={() => {
                setAuthTab("login");
                setAuthMsg("");
              }}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              className={authTab === "register" ? "active" : ""}
              onClick={() => {
                setAuthTab("register");
                setAuthMsg("");
              }}
            >
              Đăng ký thành viên
            </button>
            <button
              type="button"
              className={authTab === "forgot" ? "active" : ""}
              onClick={() => {
                setAuthTab("forgot");
                setFpStep("email");
                setAuthMsg("");
              }}
            >
              Quên mật khẩu
            </button>
          </div>

          {authTab === "forgot" ? (
            <div className="form-grid" style={{ marginTop: "16px" }}>
              <label className="full">
                Email đăng ký tài khoản *
                <input
                  type="email"
                  value={fpEmail}
                  onChange={(e) => setFpEmail(e.target.value)}
                  placeholder="email@example.com"
                  disabled={fpStep === "reset"}
                />
              </label>
              {fpStep === "reset" && (
                <>
                  <label className="full">
                    Mã OTP 6 chữ số (đã gửi về Email) *
                    <input
                      value={fpOtp}
                      maxLength={6}
                      onChange={(e) => setFpOtp(e.target.value.replace(/\D/g, ""))}
                      placeholder="Nhập 6 chữ số OTP"
                    />
                  </label>
                  <label className="full">
                    Mật khẩu mới (tối thiểu 6 ký tự) *
                    <input
                      type="password"
                      value={fpNewPass}
                      onChange={(e) => setFpNewPass(e.target.value)}
                      placeholder="Nhập mật khẩu mới..."
                    />
                  </label>
                </>
              )}
            </div>
          ) : (
            <div className="form-grid" style={{ marginTop: "16px" }}>
              {authTab === "register" && (
                <>
                  <label>
                    Họ và tên *
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                    />
                  </label>
                  <label>
                    Số điện thoại
                    <input
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="0901234567"
                    />
                  </label>
                  <label className="full">
                    Loại tài khoản
                    <select
                      value={registerRole}
                      onChange={(e) =>
                        setRegisterRole(e.target.value === "DESIGNER" ? "DESIGNER" : "CUSTOMER")
                      }
                    >
                      <option value="CUSTOMER">Khách hàng mua sắm</option>
                      <option value="DESIGNER">Nhà thiết kế (Đăng bán áo POD)</option>
                    </select>
                  </label>
                </>
              )}
              <label className="full">
                Email tài khoản *
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="email@example.com"
                />
              </label>
              <label className="full">
                Mật khẩu *
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Nhập mật khẩu..."
                />
              </label>
            </div>
          )}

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
              className={`tc-alert-banner ${authIsError ? "danger" : "success"}`}
              style={{ marginTop: "12px" }}
            >
              <Icon name={authIsError ? "alert" : "check"} size={16} />
              <span>{authMsg}</span>
            </div>
          )}

          <div className="tc-account-actions" style={{ flexDirection: "column", gap: 8 }}>
            <button
              type="submit"
              className="add-main"
              disabled={loading || (authTab === "register" && !consentNd13)}
              style={{ width: "100%" }}
            >
              {loading
                ? "Đang xác thực..."
                : authTab === "forgot"
                  ? fpStep === "email"
                    ? "Gửi OTP đặt lại mật khẩu"
                    : "Xác nhận đổi mật khẩu"
                  : authTab === "register"
                    ? "Tạo tài khoản TeeCraft"
                    : "Đăng nhập"}
            </button>
            {authTab === "forgot" && fpStep === "reset" && (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setFpStep("email");
                  setAuthMsg("");
                }}
              >
                Đổi email / Gửi lại OTP
              </button>
            )}
          </div>
        </form>
      </div>
    );
  }

  return (
    <ShopeeBuyerShell activeView="account" setView={setView}>
      <div className="tc-sh-card-intro">
        <h1>Tài khoản &amp; Sổ địa chỉ</h1>
        <span>
          Quản lý thông tin tài khoản, bảo mật OTP, đồng thuận NĐ 13/2023 và địa chỉ giao hàng.
        </span>
      </div>

        <div className="tc-account-grid">
          <section className="admin-surface tc-account-card">
            <div className="panel-head" style={{ marginBottom: 14 }}>
              <div>
                <p>Hồ sơ đã xác thực</p>
                <h2>{session.name}</h2>
              </div>
              <span
                style={{
                  fontSize: 11,
                  padding: "4px 10px",
                  borderRadius: 999,
                  background: "#e0f7f7",
                  color: "#007d80",
                  border: "1px solid #99e2e4",
                  fontWeight: 700,
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                {authUser?.role === "ADMIN"
                  ? "Quản trị viên"
                  : authUser?.role === "OPS"
                    ? "Vận hành / Xưởng"
                    : authUser?.role === "DESIGNER"
                      ? "Nhà thiết kế"
                      : authUser?.role === "REVIEWER"
                        ? "Kiểm duyệt viên"
                        : "Khách hàng"}
              </span>
            </div>

            <div style={{ display: "grid", gap: 10, fontSize: 14, marginBottom: 18 }}>
              <div>
                <small style={{ color: "var(--color-text-secondary)", display: "block" }}>
                  Email đăng nhập
                </small>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <b>{session.email}</b>
                  {authUser?.emailVerifiedAt ? (
                    <span
                      style={{
                        fontSize: 11,
                        padding: "2px 8px",
                        borderRadius: 999,
                        background: "#dcfce7",
                        color: "#15803d",
                        fontWeight: 600,
                      }}
                    >
                      Đã xác thực email
                    </span>
                  ) : (
                    <>
                      <span
                        style={{
                          fontSize: 11,
                          padding: "2px 8px",
                          borderRadius: 999,
                          background: "#fef3c7",
                          color: "#b45309",
                          fontWeight: 600,
                        }}
                      >
                        Chưa xác thực email
                      </span>
                      {onSendEmailVerifyOtp && (
                        <button
                          type="button"
                          className="text-button"
                          onClick={handleSendEmailOtp}
                        >
                          Gửi OTP xác thực
                        </button>
                      )}
                    </>
                  )}
                </div>
              </div>

              {verifyMsg && (
                <div className={`tc-alert-banner ${verifyIsError ? "danger" : "info"}`}>
                  <Icon name={verifyIsError ? "alert" : "check"} size={15} />
                  <span>{verifyMsg}</span>
                </div>
              )}

              {verifyOtpOpen && (
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <input
                    value={verifyOtpCode}
                    maxLength={6}
                    onChange={(e) => setVerifyOtpCode(e.target.value.replace(/\D/g, ""))}
                    placeholder="Nhập 6 số OTP"
                    style={{ width: 150, padding: "8px 10px", borderRadius: 8, border: "1px solid var(--color-border)" }}
                  />
                  <button type="button" className="primary dark" onClick={handleConfirmEmailOtp}>
                    Xác nhận OTP
                  </button>
                </div>
              )}

              {session.phone && (
                <div>
                  <small style={{ color: "var(--color-text-secondary)", display: "block" }}>
                    Số điện thoại
                  </small>
                  <b>{session.phone}</b>
                </div>
              )}
              <div>
                <small style={{ color: "var(--color-text-secondary)", display: "block" }}>
                  Trạng thái bảo mật NĐ 13/2023
                </small>
                <span>{session.consentNd13At || "Đã đồng thuận"}</span>
              </div>
            </div>

            {profileMsg && (
              <div
                className={`tc-alert-banner ${profileIsError ? "danger" : "success"}`}
                style={{ marginBottom: 12 }}
              >
                <Icon name={profileIsError ? "alert" : "check"} size={15} />
                <span>{profileMsg}</span>
              </div>
            )}

            {editProfileOpen && (
              <div className="form-grid" style={{ marginBottom: 14 }}>
                <label>
                  Họ và tên
                  <input
                    value={profileName}
                    onChange={(e) => setProfileName(e.target.value)}
                  />
                </label>
                <label>
                  Số điện thoại
                  <input
                    value={profilePhone}
                    onChange={(e) => setProfilePhone(e.target.value)}
                  />
                </label>
                <div className="full" style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="primary dark" onClick={handleSaveProfile}>
                    Lưu thay đổi
                  </button>
                  <button
                    type="button"
                    className="outline"
                    onClick={() => setEditProfileOpen(false)}
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}

            {passMsg && (
              <div
                className={`tc-alert-banner ${passIsError ? "danger" : "success"}`}
                style={{ marginBottom: 12 }}
              >
                <Icon name={passIsError ? "alert" : "check"} size={15} />
                <span>{passMsg}</span>
              </div>
            )}

            {changePassOpen && (
              <div className="form-grid" style={{ marginBottom: 14 }}>
                <label className="full">
                  Mật khẩu hiện tại
                  <input
                    type="password"
                    value={curPass}
                    onChange={(e) => setCurPass(e.target.value)}
                  />
                </label>
                <label>
                  Mật khẩu mới
                  <input
                    type="password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                  />
                </label>
                <label>
                  Nhập lại mật khẩu mới
                  <input
                    type="password"
                    value={confirmPass}
                    onChange={(e) => setConfirmPass(e.target.value)}
                  />
                </label>
                <div className="full" style={{ display: "flex", gap: 8 }}>
                  <button type="button" className="primary dark" onClick={handleChangePass}>
                    Cập nhật mật khẩu
                  </button>
                  <button
                    type="button"
                    className="outline"
                    onClick={() => setChangePassOpen(false)}
                  >
                    Hủy
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 18 }}>
              <button
                type="button"
                className="outline"
                style={{ margin: 0, justifyContent: "center", textAlign: "center", borderRadius: 10, padding: "10px 14px", fontWeight: 600 }}
                onClick={() => {
                  setProfileName(session.name);
                  setProfilePhone(session.phone);
                  setEditProfileOpen((v) => !v);
                  setChangePassOpen(false);
                }}
              >
                Sửa hồ sơ
              </button>
              <button
                type="button"
                className="outline"
                style={{ margin: 0, justifyContent: "center", textAlign: "center", borderRadius: 10, padding: "10px 14px", fontWeight: 600 }}
                onClick={() => {
                  setChangePassOpen((v) => !v);
                  setEditProfileOpen(false);
                }}
              >
                Đổi mật khẩu
              </button>
              {isStaff && (
                <button
                  type="button"
                  className="primary"
                  style={{ gridColumn: "1 / -1", margin: 0, justifyContent: "center", textAlign: "center", borderRadius: 10, padding: "10px 14px" }}
                  onClick={() => setRole(staffPortal)}
                >
                  Vào{" "}
                  {staffPortal === "designer"
                    ? "Kênh Thiết kế"
                    : staffPortal === "factory"
                      ? "Cổng Xưởng in"
                      : "Trang Quản trị"}
                </button>
              )}
            </div>
          </section>

          <section className="admin-surface tc-account-card">
            <div className="panel-head" style={{ marginBottom: "14px" }}>
              <div>
                <p>Giao hàng nhanh - 63 Tỉnh/Thành Việt Nam</p>
                <h2>Sổ địa chỉ nhận hàng ({session.addresses.length})</h2>
              </div>
            </div>

            {addrMsg && (
              <div
                className={`tc-alert-banner ${addrIsError ? "danger" : "success"}`}
                style={{ marginBottom: 12 }}
              >
                <Icon name={addrIsError ? "alert" : "check"} size={16} />
                <span>{addrMsg}</span>
              </div>
            )}

            <div className="tc-address-list">
              {session.addresses.length === 0 ? (
                <p style={{ color: "var(--color-text-secondary)", fontSize: 13 }}>
                  Bạn chưa có địa chỉ giao hàng nào. Hãy thêm địa chỉ bên dưới.
                </p>
              ) : (
                session.addresses.map((addr) => (
                  <article
                    key={addr.id}
                    className={`tc-address-item ${addr.isDefault ? "default" : ""}`}
                  >
                    <div className="tc-address-item-body">
                      <b>
                        {addr.recipient} {addr.isDefault && <em>Mặc định</em>}
                      </b>
                      <p>
                        {[addr.street, addr.ward, addr.district, addr.city]
                          .filter(Boolean)
                          .join(", ")}
                      </p>
                      <small>SĐT: {addr.phone}</small>
                    </div>
                    <div className="tc-address-item-actions">
                      {!addr.isDefault && (
                        <button
                          type="button"
                          className="outline"
                          onClick={() => onSetDefaultAddress(addr.id)}
                        >
                          Đặt mặc định
                        </button>
                      )}
                      {onUpdateAddress && (
                        <button
                          type="button"
                          className="outline"
                          onClick={() => startEditAddress(addr)}
                        >
                          Sửa
                        </button>
                      )}
                      {onDeleteAddress && (
                        <button
                          type="button"
                          className="outline"
                          style={{ color: "#dc2626", borderColor: "#fecaca", background: "#fff5f5" }}
                          onClick={() => handleDeleteAddr(addr.id)}
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                  </article>
                ))
              )}
            </div>

            <h3 style={{ marginTop: "18px", marginBottom: "10px", fontSize: "15px", fontWeight: 700 }}>
              {editingAddrId ? "Chỉnh sửa địa chỉ nhận hàng" : "Thêm địa chỉ mới"}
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
                  placeholder="0903421886"
                />
              </label>
              <label>
                Số nhà, tên đường *
                <input
                  value={newStreet}
                  onChange={(e) => setNewStreet(e.target.value)}
                  placeholder="45 Lê Lợi"
                />
              </label>
              <label>
                Phường / Xã
                <input
                  value={newWard}
                  onChange={(e) => setNewWard(e.target.value)}
                  placeholder="Phường Bến Nghé"
                />
              </label>
              <label>
                Tỉnh / Thành phố
                <select
                  value={newCity}
                  onChange={(e) => {
                    const nextProv = e.target.value;
                    setNewCity(nextProv);
                    const nextDistricts = getDistrictSuggestions(nextProv);
                    setNewDistrict(nextDistricts[0] || "");
                  }}
                >
                  {VIETNAM_PROVINCES.map((prov) => (
                    <option key={prov} value={prov}>
                      {prov}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Quận / Huyện / Thị xã
                {districtSuggestions.length > 0 ? (
                  <select
                    value={districtSuggestions.includes(newDistrict) ? newDistrict : districtSuggestions[0]}
                    onChange={(e) => setNewDistrict(e.target.value)}
                  >
                    {districtSuggestions.map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    value={newDistrict}
                    onChange={(e) => setNewDistrict(e.target.value)}
                    placeholder="Nhập Quận / Huyện"
                  />
                )}
              </label>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: "14px" }}>
              <button
                type="button"
                className="primary"
                style={{
                  flex: 1,
                  margin: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  textAlign: "center",
                  borderRadius: 10,
                  padding: "11px 16px",
                  fontWeight: 700,
                  background: "var(--brand-primary)",
                  borderColor: "var(--brand-primary)",
                  color: "#ffffff",
                }}
                onClick={handleSubmitAddress}
              >
                {editingAddrId ? "Lưu cập nhật địa chỉ" : "+ Thêm địa chỉ giao hàng"}
              </button>
              {editingAddrId && (
                <button
                  type="button"
                  className="outline"
                  onClick={resetAddressForm}
                >
                  Hủy sửa
                </button>
              )}
            </div>
          </section>
        </div>
    </ShopeeBuyerShell>
  );
}
