import { useCallback, useState } from 'react';
import StudentDashboard from './StudentDashboard';
import RoleDashboard from './RoleDashboard';
import { api, setAuthToken } from './api.js';
import './App.css';

function App() {
    const [mode, setMode] = useState('login');
    const [currentUser, setCurrentUser] = useState(null);

    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [studentNumber, setStudentNumber] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [rememberMe, setRememberMe] = useState(false);

    const [errors, setErrors] = useState({});
    const [message, setMessage] = useState('');
    const [submitting, setSubmitting] = useState(false);

    const handleBalanceChange = useCallback((nextBalance) => {
        setCurrentUser((prev) => (prev ? { ...prev, walletBalance: nextBalance } : prev));
    }, []);

    const handleLogout = useCallback(async () => {
        try {
            await api.logout();
        } catch {
            // Token cleared regardless of network status
        }
        setAuthToken('');
        setCurrentUser(null);
        setPassword('');
        setMessage('');
    }, []);

    const handleSubmit = async (event) => {
        event.preventDefault();

        const newErrors = {};
        if (!username.trim()) {
            newErrors.username = 'لطفاً نام کاربری را وارد کنید.';
        }
        if (!password.trim()) {
            newErrors.password = 'لطفاً رمز عبور را وارد کنید.';
        }
        if (mode === 'register') {
            if (!firstName.trim()) newErrors.firstName = 'لطفاً نام را وارد کنید.';
            if (!lastName.trim()) newErrors.lastName = 'لطفاً نام خانوادگی را وارد کنید.';
            if (!studentNumber.trim()) newErrors.studentNumber = 'لطفاً شماره دانشجویی را وارد کنید.';
        }

        setErrors(newErrors);
        setMessage('');
        if (Object.keys(newErrors).length > 0) return;

        setSubmitting(true);
        try {
            const response =
                mode === 'login'
                    ? await api.login({ username: username.trim(), password, rememberMe })
                    : await api.register({
                          username: username.trim(),
                          password,
                          firstName: firstName.trim(),
                          lastName: lastName.trim(),
                          studentNumber: studentNumber.trim(),
                      });
            setAuthToken(response.token);
            setCurrentUser(response.user);
        } catch (err) {
            setMessage(err.message || 'خطا در ورود به سامانه.');
        } finally {
            setSubmitting(false);
        }
    };

    if (
        !currentUser &&
        import.meta.env.DEV &&
        new URLSearchParams(window.location.search).get('preview') === 'student'
    ) {
        return (
            <StudentDashboard
                student={{
                    firstName: 'کیارش',
                    lastName: 'حیدری',
                    studentNumber: '401123456',
                    walletBalance: 38000,
                }}
                previewOnly
            />
        );
    }

    if (currentUser) {
        if (currentUser.role === 'manager' || currentUser.role === 'warehouse') {
            return (
                <RoleDashboard
                    role={currentUser.role}
                    student={currentUser}
                    onLogout={handleLogout}
                />
            );
        }
        return (
            <StudentDashboard
                student={currentUser}
                onBalanceChange={handleBalanceChange}
                onLogout={handleLogout}
            />
        );
    }

    return (
        <main className="login-wrapper">
            <section className="login-card">
                <header className="login-header">
                    <div className="logo">
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                            aria-hidden="true"
                        >
                            <path
                                d="M13 4H19C20.1 4 21 4.9 21 6V18C21 19.1 20.1 20 19 20H13"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                            />
                            <path
                                d="M3 12H15M10 7L15 12L10 17"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            />
                        </svg>
                    </div>

                    <h1>سامانه اتوماسیون تغذیه</h1>
                </header>

                <div className="auth-tabs" role="tablist" aria-label="نوع عملیات حساب کاربری">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'login'}
                        className={mode === 'login' ? 'active' : ''}
                        onClick={() => {
                            setMode('login');
                            setErrors({});
                            setMessage('');
                        }}
                    >
                        ورود
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={mode === 'register'}
                        className={mode === 'register' ? 'active' : ''}
                        onClick={() => {
                            setMode('register');
                            setErrors({});
                            setMessage('');
                        }}
                    >
                        ثبت‌نام دانشجو
                    </button>
                </div>

                <form onSubmit={handleSubmit} noValidate>
                    {mode === 'register' && (
                        <>
                            <div className="form-group">
                                <label htmlFor="firstName">نام</label>
                                <input
                                    type="text"
                                    id="firstName"
                                    placeholder="نام خود را وارد کنید"
                                    value={firstName}
                                    onChange={(e) => {
                                        setFirstName(e.target.value);
                                        setErrors((prev) => ({ ...prev, firstName: '' }));
                                    }}
                                />
                                <small className="error-message">{errors.firstName}</small>
                            </div>

                            <div className="form-group">
                                <label htmlFor="lastName">نام خانوادگی</label>
                                <input
                                    type="text"
                                    id="lastName"
                                    placeholder="نام خانوادگی خود را وارد کنید"
                                    value={lastName}
                                    onChange={(e) => {
                                        setLastName(e.target.value);
                                        setErrors((prev) => ({ ...prev, lastName: '' }));
                                    }}
                                />
                                <small className="error-message">{errors.lastName}</small>
                            </div>

                            <div className="form-group">
                                <label htmlFor="studentNumber">شماره دانشجویی</label>
                                <input
                                    type="text"
                                    id="studentNumber"
                                    inputMode="numeric"
                                    placeholder="مثلاً 402123456"
                                    value={studentNumber}
                                    onChange={(e) => {
                                        setStudentNumber(e.target.value);
                                        setErrors((prev) => ({ ...prev, studentNumber: '' }));
                                    }}
                                />
                                <small className="error-message">{errors.studentNumber}</small>
                            </div>
                        </>
                    )}

                    <div className="form-group">
                        <label htmlFor="username">نام کاربری</label>

                        <input
                            type="text"
                            id="username"
                            placeholder={
                                mode === 'login'
                                    ? 'نام کاربری یا شماره دانشجویی'
                                    : 'یک نام کاربری انتخاب کنید'
                            }
                            autoComplete="username"
                            value={username}
                            onChange={(event) => {
                                setUsername(event.target.value);
                                setErrors((prev) => ({ ...prev, username: '' }));
                                setMessage('');
                            }}
                        />

                        <small className="error-message">{errors.username}</small>
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">رمز عبور</label>

                        <div className="input-wrapper password-wrapper">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                id="password"
                                placeholder="رمز عبور خود را وارد کنید"
                                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                                value={password}
                                onChange={(event) => {
                                    setPassword(event.target.value);
                                    setErrors((prev) => ({ ...prev, password: '' }));
                                    setMessage('');
                                }}
                            />

                            <button
                                type="button"
                                className="toggle-password"
                                onClick={() => setShowPassword(!showPassword)}
                            >
                                {showPassword ? 'مخفی کردن' : 'نمایش'}
                            </button>
                        </div>

                        <small className="error-message">{errors.password}</small>
                    </div>

                    {mode === 'login' && (
                        <div className="form-options">
                            <label className="remember-me">
                                <input
                                    type="checkbox"
                                    checked={rememberMe}
                                    onChange={(event) => setRememberMe(event.target.checked)}
                                />
                                <span>مرا به خاطر بسپار</span>
                            </label>
                        </div>
                    )}

                    <button type="submit" className="login-button" disabled={submitting}>
                        {submitting
                            ? 'در حال ارسال...'
                            : mode === 'login'
                              ? 'ورود به سامانه'
                              : 'ایجاد حساب کاربری'}
                    </button>

                    <p
                        className={`form-message ${message ? 'error' : ''}`}
                        role="status"
                    >
                        {message}
                    </p>
                </form>

                {mode === 'login' && (
                    <aside className="demo-accounts" aria-label="حساب‌های آزمایشی">
                        <p className="demo-accounts-title">حساب‌های نمونه (رمز عبور: 123456):</p>
                        <div className="demo-account-chips">
                            <button
                                type="button"
                                onClick={() => {
                                    setUsername('student1');
                                    setPassword('123456');
                                }}
                            >
                                دانشجو (student1)
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setUsername('student2');
                                    setPassword('123456');
                                }}
                            >
                                دانشجو ۲ (student2)
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setUsername('manager');
                                    setPassword('123456');
                                }}
                            >
                                مدیر تغذیه (manager)
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setUsername('warehouse');
                                    setPassword('123456');
                                }}
                            >
                                انباردار (warehouse)
                            </button>
                        </div>
                    </aside>
                )}
            </section>
        </main>
    );
}

export default App;
