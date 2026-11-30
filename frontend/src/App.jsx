import StudentDashboard from './StudentDashboard';
import RoleDashboard from './RoleDashboard';
import { useState } from 'react';
import './App.css';

function App() {
    const [username, setUsername] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [rememberMe, setRememberMe] = useState(false);

    const [errors, setErrors] = useState({
        username: '',
        password: ''
    });

    const [message, setMessage] = useState('');

    const handleSubmit = (event) => {
        event.preventDefault();

        const newErrors = {
            username: '',
            password: ''
        };

        if (!username.trim()) {
            newErrors.username = 'لطفاً نام کاربری را وارد کنید.';
        }

        if (!password.trim()) {
            newErrors.password = 'لطفاً رمز عبور را وارد کنید.';
        }

        setErrors(newErrors);
        setMessage('');

        if (newErrors.username || newErrors.password) {
            return;
        }

        setMessage(
            'اعتبارسنجی اولیه انجام شد. اتصال به سامانه در مرحله بعد انجام می‌شود.'
        );
    };

    if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('preview') === 'student') {
        return <StudentDashboard student={{ firstName: 'کیارش', lastName: 'حیدری', walletBalance: 38000 }} />;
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

                <form onSubmit={handleSubmit} noValidate>

                    <div className="form-group">
                        <label htmlFor="username">نام کاربری</label>

                        <input
                            type="text"
                            id="username"
                            placeholder="نام کاربری خود را وارد کنید"
                            autoComplete="username"
                            value={username}
                            onChange={(event) => {
                                setUsername(event.target.value);
                                setErrors(prev => ({
                                    ...prev,
                                    username: ''
                                }));
                                setMessage('');
                            }}
                        />

                        <small className="error-message">
                            {errors.username}
                        </small>
                    </div>

                    <div className="form-group">
                        <label htmlFor="password">رمز عبور</label>

                        <div className="input-wrapper password-wrapper">
                            <input
                                type={showPassword ? 'text' : 'password'}
                                id="password"
                                placeholder="رمز عبور خود را وارد کنید"
                                autoComplete="current-password"
                                value={password}
                                onChange={(event) => {
                                    setPassword(event.target.value);
                                    setErrors(prev => ({
                                        ...prev,
                                        password: ''
                                    }));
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

                        <small className="error-message">
                            {errors.password}
                        </small>
                    </div>

                    <div className="form-options">
                        <label className="remember-me">
                            <input
                                type="checkbox"
                                checked={rememberMe}
                                onChange={(event) =>
                                    setRememberMe(event.target.checked)
                                }
                            />
                            <span>مرا به خاطر بسپار</span>
                        </label>
                    </div>

                    <button type="submit" className="login-button">
                        ورود به سامانه
                    </button>

                    <p
                        className={`form-message ${message ? 'success' : ''}`}
                        role="status"
                    >
                        {message}
                    </p>

                </form>
            </section>
        </main>
    );
}

export default App;
