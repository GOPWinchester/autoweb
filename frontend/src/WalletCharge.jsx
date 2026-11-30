import { useEffect, useState } from 'react';
import { api } from './api.js';
import { formatToman } from './reservationModel.js';
import './WalletCharge.css';

const PRESET_AMOUNTS = [20000, 50000, 100000, 200000];

const dateFmt = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Tehran',
});

export default function WalletCharge({ balance, onBalanceUpdate, onBack }) {
    const [amount, setAmount] = useState('50000');
    const [entries, setEntries] = useState([]);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [feedback, setFeedback] = useState(null);

    useEffect(() => {
        let active = true;
        api.getWallet()
            .then((data) => {
                if (!active) return;
                setEntries(data.entries || []);
                if (typeof data.walletBalance === 'number') {
                    onBalanceUpdate?.(data.walletBalance);
                }
            })
            .catch((err) => {
                if (active) setFeedback({ type: 'error', text: err.message });
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [onBalanceUpdate]);

    async function handleTopup(event) {
        event.preventDefault();
        setFeedback(null);
        setSubmitting(true);
        try {
            const data = await api.topupWallet(amount);
            if (data.mode === 'gateway' && data.paymentUrl) {
                setFeedback({ type: 'success', text: data.message });
                window.location.assign(data.paymentUrl);
                return;
            }
            if (typeof data.walletBalance === 'number') {
                onBalanceUpdate?.(data.walletBalance);
            }
            if (data.entry) {
                setEntries((prev) => [data.entry, ...prev]);
            }
            setFeedback({
                type: 'success',
                text: `${data.message}${data.refId ? ` (کد پیگیری: ${data.refId})` : ''}`,
            });
        } catch (err) {
            setFeedback({ type: 'error', text: err.message });
        } finally {
            setSubmitting(false);
        }
    }

    return (
        <main className="student-dashboard wallet-charge" dir="rtl" lang="fa">
            <div className="wallet-content">
                <header className="wallet-heading">
                    <div>
                        <h1>شارژ کیف پول</h1>
                        <p className="wallet-balance-note">
                            موجودی فعلی: <strong aria-live="polite">{formatToman(balance)}</strong>
                        </p>
                    </div>
                    <button
                        type="button"
                        className="reservation-back"
                        onClick={onBack}
                        aria-label="بازگشت به منوی اصلی"
                        title="بازگشت به منوی اصلی"
                    >
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            aria-hidden="true"
                        >
                            <path d="M19 12H5m7-7-7 7 7 7" />
                        </svg>
                    </button>
                </header>

                <div className="wallet-grid">
                    <section className="wallet-card" aria-labelledby="wallet-topup-title">
                        <h2 id="wallet-topup-title">افزایش موجودی</h2>

                        <div className="wallet-presets" role="group" aria-label="مبالغ پیشنهادی">
                            {PRESET_AMOUNTS.map((preset) => (
                                <button
                                    key={preset}
                                    type="button"
                                    className="wallet-preset-btn"
                                    aria-pressed={Number(amount) === preset}
                                    onClick={() => setAmount(String(preset))}
                                >
                                    {formatToman(preset)}
                                </button>
                            ))}
                        </div>

                        <form onSubmit={handleTopup}>
                            <label className="wallet-field">
                                مبلغ دلخواه (تومان)
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={amount}
                                    onChange={(e) => setAmount(e.target.value)}
                                    placeholder="مثلاً ۵۰۰۰۰"
                                    required
                                />
                            </label>

                            <button type="submit" className="login-button" disabled={submitting}>
                                {submitting ? 'در حال ثبت...' : 'پرداخت و شارژ کیف پول'}
                            </button>
                        </form>

                        {feedback && (
                            <p className={`wallet-status-box ${feedback.type}`} role="status">
                                {feedback.text}
                            </p>
                        )}
                    </section>

                    <section className="wallet-card" aria-labelledby="wallet-ledger-title">
                        <h2 id="wallet-ledger-title">گردش حساب کیف پول</h2>

                        {loading ? (
                            <p className="wallet-empty">در حال دریافت تراکنش‌ها...</p>
                        ) : entries.length === 0 ? (
                            <p className="wallet-empty">هنوز تراکنشی ثبت نشده است.</p>
                        ) : (
                            <div className="wallet-ledger-list">
                                {entries.map((entry) => (
                                    <div key={entry.id} className="wallet-ledger-row">
                                        <div className="wallet-ledger-meta">
                                            <strong>{entry.kindLabel}</strong>
                                            <span>
                                                {dateFmt.format(new Date(entry.createdAt))} · مانده:{' '}
                                                {formatToman(entry.balanceAfter)}
                                            </span>
                                        </div>
                                        <span
                                            className={`wallet-ledger-amount ${
                                                entry.amount >= 0 ? 'positive' : 'negative'
                                            }`}
                                        >
                                            {entry.amount >= 0 ? '+' : ''}
                                            {formatToman(entry.amount)}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </section>
                </div>
            </div>

            <footer className="student-footer">
                <span>سامانه اتوماسیون تغذیه</span>
                <span className="footer-divider">|</span>
                <span>تمامی حقوق محفوظ است.</span>
            </footer>
        </main>
    );
}
