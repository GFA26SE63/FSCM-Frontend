import { branding } from '@/shared/lib/branding';
import { matchPath } from 'react-router-dom';
import {
  useRef,
  useState,
} from 'react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
} from 'lucide-react';

import {
  Navigate,
  useLocation,
} from '@/shared/router/compat';
import {
  useAuth,
} from '@/shared/auth/AuthContext';
import { GoogleSignInButton } from '@/shared/auth/GoogleSignInButton';
import {
  authApi,
} from '@/shared/auth/authApi';
import type {
  PortalRole,
} from '@/shared/auth/roles';
import {
  errorMessage,
  toApiError,
} from '@/shared/api/errors';
import {
  env,
} from '@/shared/lib/env';
import {
  Button,
  Checkbox,
  FormField,
  Input,
  Modal,
} from '@/shared/ui';
import {
  APP_ROUTES,
} from '../routes';
import './login.css';

type LoginMethod =
  | 'password'
  | 'google';

const rememberedEmailKey =
  'fscm.remembered-login-email';

function getReturnPath(
  state: unknown,
  role: PortalRole,
): string | null {
  if (
    typeof state !== 'object' ||
    state === null ||
    !('from' in state) ||
    typeof state.from !== 'string'
  ) {
    return null;
  }

  const path = state.from;

  if (
    !path.startsWith('/') ||
    path.startsWith('//') ||
    path.includes('\\') ||
    /[?#]/.test(path)
  ) {
    return null;
  }

  const route = APP_ROUTES.find(
    (item) => {
      const patterns = [
        `/${item.key}`,
        ...(item.sub ?? []).map(
          (sub) =>
            `/${item.key}/${sub.path}`,
        ),
      ];

      return patterns.some(
        (pattern) =>
          matchPath(path, {
            path: pattern,
            exact: true,
            strict: false,
          }) !== null,
      );
    },
  );

  if (
    !route ||
    !route.roles.includes(role)
  ) {
    return null;
  }

  return path;
}

function DistributionMap() {
  return (
    <svg className="login-map" viewBox="-4 -8 608 390" aria-hidden="true">
      <defs>
        <g id="login-parcel">
          <path fill="#ffcd85" d="M0 0 12-6 24 0 12 6Z" />
          <path fill="#f8a947" d="M0 0 12 6V20L0 14Z" />
          <path fill="#da793a" d="M12 6 24 0V14L12 20Z" />
          <path fill="#ffedd2" d="M5-2.5 8-4 20 2V7L17 8.5V3.5Z" />
        </g>
        <g id="login-tree">
          <ellipse rx="15" ry="6" fill="#9bb6ec" opacity=".5" />
          <path d="M0 0V-17" stroke="#2b5481" strokeWidth="4" />
          <path d="M0-50C-13-50-24-9 0-9S13-50 0-50" fill="#10bfa0" />
          <path d="M0-9C24-9 13-50 0-50Q11-20 0-9" fill="#07937e" />
        </g>
        <g id="login-wheel">
          <ellipse rx="9" ry="12" fill="#112957" />
          <ellipse rx="5" ry="6" fill="#aac8fb" />
        </g>
        <g id="login-pin">
          <path fill="currentColor" d="M0 0S-18-17-18-30A18 18 0 0 1 18-30C18-17 0 0 0 0" />
          <circle cy="-30" r="7" fill="white" />
        </g>
      </defs>

      {/* Warehouse, delivery vehicle and point of sale share the same street grid. */}
      <path d="M0 150 300 0 600 150 300 300ZM0 228 300 78 600 228 300 378Z"
        fill="none" stroke="#c7dcff" strokeWidth="2" />
      <path d="M18 188 322 340 575 213M40 199 308 65 566 194M95 73 475 262"
        fill="none" stroke="white" strokeWidth="32" strokeLinejoin="round" />
      <path d="M104 167 54 192Q47 196 57 201L309 327Q322 334 335 327L460 265"
        stroke="var(--c-primary)" fill="none" strokeWidth="4" strokeDasharray="8 10" strokeLinecap="round" />
      <circle cx="460" cy="265" r="7" fill="#08ab8d" stroke="white" strokeWidth="3" />
      <use href="#login-tree" x="278" y="105" />
      <use href="#login-tree" x="301" y="115" />
      <path fill="#b7cff9" d="M41 142 164 204 294 139 171 78Z" />
      <path fill="#fafdff" d="M64 145V79L119 81 174 134V200Z" />
      <path fill="#91b5f5" d="M174 134 274 84V150L174 200Z" />
      <path fill="#417df1" d="M58 79 158 29 219 31 119 81Z" />
      <path fill="#2563e3" d="M119 81 219 31 280 87 180 137Z" />
      <path stroke="#1745ac" strokeWidth="6" fill="none" strokeLinejoin="round" d="M58 79 119 81 180 137 280 87" />
      <g transform="translate(64 79) skewY(26.565)">
        <path fill="#255ccf" d="M0 56H110V66H0Z" />
        <path fill="#132f66" d="M16 66V22H48V66M62 66V22H94V66" />
        <path stroke="#73a8ff" strokeWidth="4" d="M16 25H48M16 31H48M62 25H94M62 31H94M62 37H94M62 43H94M62 49H94M62 55H94M62 61H94" />
      </g>
      <path d="M188 158 261 122M188 179 261 143" stroke="#5183da" strokeWidth="11" strokeDasharray="19 7" />
      <use href="#login-parcel" x="74" y="148" />
      <use href="#login-parcel" x="49" y="160" />
      <use href="#login-parcel" x="62" y="139" />
      <use href="#login-pin" x="128" y="46" color="var(--c-primary)" />

      <use href="#login-tree" x="521" y="191" />
      <use href="#login-tree" x="547" y="201" />
      <path fill="#b7cff9" d="M336 204 446 259 546 209 436 154Z" />
      <path fill="#fff" d="M356 195V132L448 178V241Z" />
      <path fill="#9bbdf8" d="M448 178 520 142V205L448 241Z" />
      <path fill="#fff" d="M351 130 428 92 525 140 448 178Z" />
      <path fill="#dbe9ff" d="M372 130 428 102 505 140 448 168Z" />
      <path fill="#0b957b" d="M351 130V141L448 189 525 151V140L448 178Z" />
      <g transform="translate(356 132) skewY(26.565)">
        <path fill="#2b569e" d="M8 56V26H54V56M61 63V26H83V63" />
        <path fill="#82cfff" d="M11 53V29H29V53M32 53V29H51V53M64 58V29H80V58" />
        <path fill="#0cc59d" d="M-3 9H95L83 31H-15Z" />
        <path d="M-1 30 10 10M23 30 34 10M47 30 58 10M71 30 82 10" stroke="white" strokeWidth="10" />
        <path stroke="#07866e" strokeWidth="5" d="M-15 31H83" />
      </g>
      <use href="#login-pin" x="438" y="119" color="#07937e" />
      <use href="#login-parcel" x="463" y="227" />
      <use href="#login-parcel" x="488" y="215" />
      <use href="#login-tree" x="336" y="211" />
      <use href="#login-tree" x="181" y="292" />
      <use href="#login-tree" x="207" y="305" />

      <path fill="#82a7e6" opacity=".65" d="M204 270 319 328 373 301 258 243Z" />
      <path fill="#132e62" d="M214 264 323 319 368 296 258 242Z" />
      <path fill="#fafdff" d="M211 209 253 188 334 228 292 249Z" />
      <path fill="#a8caff" d="M292 249 334 228V279L292 300Z" />
      <path fill="#fff" d="M211 209 292 249V300L211 260Z" />
      <path fill="#245edc" d="M211 250 292 290V300L211 260Z" />
      <path d="M237 236 260 248 255 238M260 248 253 251" stroke="#295fd5" strokeWidth="5" strokeLinejoin="round" fill="none" />
      <path fill="#357bf8" d="M295 303V262L336 241 357 251 368 273V295L326 318Z" />
      <path fill="#78acff" d="M295 262 336 241 357 251 316 272Z" />
      <path fill="#184ab6" d="M316 272 357 251 368 273V295L326 318V294Z" />
      <path fill="#123161" d="M300 269 313 275 320 292 300 282ZM320 274 355 256 362 271 327 289Z" />
      <path d="M328 305 336 301M357 290 365 286" stroke="#ffde79" strokeWidth="5" />
      <use href="#login-wheel" x="230" y="271" />
      <use href="#login-wheel" x="305" y="309" />
    </svg>
  );
}

export function LoginPage() {
  const {
    status,
    user,
    sessionMessage,
    loginWithPassword,
    loginWithGoogle,
  } = useAuth();

  const location = useLocation();
  const submitting = useRef(false);

  const [email, setEmail] = useState(
    () =>
      localStorage.getItem(
        rememberedEmailKey,
      ) ?? '',
  );

  const [password, setPassword] =
    useState('');

  const [showPassword, setShowPassword] =
    useState(false);

  const [
    rememberLogin,
    setRememberLogin,
  ] = useState(false);

  const [busy, setBusy] =
    useState<LoginMethod | null>(null);

  const [error, setError] =
    useState<string | null>(null);

  const [forgotOpen, setForgotOpen] =
    useState(false);

  const [resetEmail, setResetEmail] =
    useState('');

  const [resetBusy, setResetBusy] =
    useState(false);

  const [resetMessage, setResetMessage] =
    useState<string | null>(null);

  const [resetError, setResetError] =
    useState<string | null>(null);

  const isBusy = busy !== null;

  if (status === 'loading') {
    return (
      <div className="boot">
        Đang khôi phục phiên đăng nhập…
      </div>
    );
  }

  if (
    status === 'authenticated' &&
    user
  ) {
    const destination =
      getReturnPath(
        location.state,
        user.role,
      ) ?? '/';

    return (
      <Navigate
        to={destination}
        replace
      />
    );
  }

  const submitPassword = async () => {
    if (submitting.current) return;

    if (!email.trim() || !password) {
      setError(
        'Vui lòng nhập email và mật khẩu.',
      );
      return;
    }

    submitting.current = true;
    setBusy('password');
    setError(null);

    try {
      await loginWithPassword(
        email.trim(),
        password.trim(),
        rememberLogin,
      );

      if (rememberLogin) {
        localStorage.setItem(
          rememberedEmailKey,
          email.trim(),
        );
      } else {
        localStorage.removeItem(
          rememberedEmailKey,
        );
      }

      setPassword('');
    } catch (cause) {
      const error = toApiError(cause);
      setError(error.code === 'invalid_credentials' ? error.message : errorMessage(error));
    } finally {
      submitting.current = false;
      setBusy(null);
    }
  };

  const submitGoogle = async (
    googleIdToken: string,
  ) => {
    if (submitting.current) return;

    submitting.current = true;
    setBusy('google');
    setError(null);

    try {
      await loginWithGoogle(
        googleIdToken,
        rememberLogin,
      );

      if (!rememberLogin) {
        localStorage.removeItem(
          rememberedEmailKey,
        );
      }
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      submitting.current = false;
      setBusy(null);
    }
  };

  const openForgotPassword = () => {
    setResetEmail(email.trim());
    setResetMessage(null);
    setResetError(null);
    setForgotOpen(true);
  };

  const requestPasswordReset =
    async () => {
      if (
        !resetEmail.trim() ||
        resetBusy
      ) {
        return;
      }

      setResetBusy(true);
      setResetMessage(null);
      setResetError(null);

      try {
        await authApi
          .requestPasswordReset(
            resetEmail,
          );

        setResetMessage(
          'Nếu email thuộc một tài khoản FSCM, liên kết đặt lại mật khẩu đã được gửi tới email này.',
        );
      } catch (cause) {
        setResetError(
          errorMessage(cause),
        );
      } finally {
        setResetBusy(false);
      }
    };

  return (
    <main className="login-wrap">
      <div className="login-cover">
        <header className="login-brand" aria-label="Cổng quản trị FSCM">
          <img
            src={branding.logo}
            alt="Biểu trưng FSCM"
            width="48"
            height="48"
            style={{ objectFit: 'contain' }}
          />
          <strong>FSCM</strong>
          <span>Cổng quản trị</span>
        </header>
        <div className="login-intro">
          <DistributionMap />
          <p>Quản lý chuỗi cung ứng</p>
          <span>Theo dõi đơn hàng, tồn kho và giao nhận từ kho đến điểm bán.</span>
        </div>
      </div>
      <form
        className="login-card"
        aria-labelledby="login-title"
        aria-busy={isBusy}
        onSubmit={(event) => {
          event.preventDefault();
          void submitPassword();
        }}
      >
        <header className="login-heading">
          <h1 id="login-title">Đăng nhập</h1>
          <p>Dùng tài khoản FSCM{env.google.clientId && ' hoặc Google'} để tiếp tục.</p>
        </header>

        {sessionMessage && (
          <div
            className="callout callout-info"
            role="status"
          >
            {sessionMessage}
          </div>
        )}

        {error && (
          <div
            className="callout callout-danger"
            role="alert"
          >
            {error}
          </div>
        )}

        <FormField label="Email">
          <span className="login-field">
            <Mail size={18} aria-hidden />
            <Input
              type="email"
              name="email"
              value={email}
              required
              disabled={isBusy}
              autoComplete="username"
              placeholder="Nhập địa chỉ email"
              onChange={(event) => setEmail(event.target.value)}
            />
          </span>
        </FormField>

        <div className="lbl">
          <label htmlFor="login-password">Mật khẩu</label>
          <div className="password-input login-field">
            <LockKeyhole size={18} aria-hidden />
            <Input
              id="login-password"
              type={
                showPassword
                  ? 'text'
                  : 'password'
              }
              name="password"
              value={password}
              required
              disabled={isBusy}
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              onChange={(event) =>
                setPassword(
                  event.target.value,
                )
              }
            />

            <button
              type="button"
              className="password-toggle"
              aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
              aria-pressed={showPassword}
              disabled={isBusy}
              onClick={() =>
                setShowPassword(
                  (visible) =>
                    !visible,
                )
              }
            >
              {showPassword ? (
                <EyeOff size={18} />
              ) : (
                <Eye size={18} />
              )}
            </button>
          </div>
        </div>

        <div className="login-options">
          <Checkbox
            label="Ghi nhớ đăng nhập"
            checked={rememberLogin}
            disabled={isBusy}
            onChange={(checked) => {
              setRememberLogin(
                checked,
              );

              if (!checked) {
                localStorage.removeItem(
                  rememberedEmailKey,
                );
              }
            }}
          />

          <button
            type="button"
            className="link-btn"
            disabled={isBusy}
            onClick={
              openForgotPassword
            }
          >
            Quên mật khẩu?
          </button>
        </div>

        <Button
          type="submit"
          variant="primary"
          block
          loading={
            busy === 'password'
          }
          disabled={isBusy}
        >
          {busy === 'password' ? 'Đang đăng nhập…' : 'Đăng nhập'}
          {!isBusy && <ArrowRight size={18} aria-hidden />}
        </Button>

        {env.google.clientId && (
          <>
            <div className="oauth-divider">hoặc</div>
            <GoogleSignInButton
              clientId={env.google.clientId}
              disabled={isBusy}
              onCredential={(credential) => void submitGoogle(credential)}
              onError={() => setError('Đăng nhập Google thất bại. Hãy thử lại.')}
            />
          </>
        )}

        {busy === 'google' && (
          <p
            className="muted small"
            role="status"
          >
            Đang đăng nhập bằng Google…
          </p>
        )}
      </form>

      <Modal
        open={forgotOpen}
        title="Quên mật khẩu"
        subtitle="Nhập email tài khoản FSCM để nhận hướng dẫn đặt lại mật khẩu."
        width={440}
        onClose={() => {
          if (!resetBusy) {
            setForgotOpen(false);
          }
        }}
        footer={
          <>
            <Button
              disabled={resetBusy}
              onClick={() =>
                setForgotOpen(false)
              }
            >
              Hủy
            </Button>

            <Button
              variant="primary"
              loading={resetBusy}
              disabled={
                !resetEmail.trim() ||
                resetBusy
              }
              onClick={() =>
                void requestPasswordReset()
              }
            >
              Gửi yêu cầu
            </Button>
          </>
        }
      >
        {resetMessage ? (
          <div
            className="callout callout-ok"
            role="status"
          >
            {resetMessage}
          </div>
        ) : (
          <FormField label="Email">
            <Input
              type="email"
              name="reset-email"
              value={resetEmail}
              required
              autoComplete="email"
              disabled={resetBusy}
              autoFocus
              placeholder="Nhập email tài khoản FSCM"
              onChange={(event) =>
                setResetEmail(
                  event.target.value,
                )
              }
              onKeyDown={(event) => {
                if (
                  event.key ===
                  'Enter'
                ) {
                  event.preventDefault();
                  void requestPasswordReset();
                }
              }}
            />
          </FormField>
        )}

        {resetError && (
          <div
            className="callout callout-danger"
            role="alert"
          >
            {resetError}
          </div>
        )}
      </Modal>
    </main>
  );
}
