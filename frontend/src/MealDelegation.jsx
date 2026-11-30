import { useEffect, useState } from 'react';
import { api } from './api.js';
import { getReservationWeeks } from './reservationModel.js';
import './MealDelegation.css';

const storageKey = 'nutrition-automation:meal-delegations';
const mealOptions = ['صبحانه', 'ناهار', 'شام'];

const statusLabels = {
    pending: 'در انتظار تأیید نماینده',
    approved: 'تأیید شده',
    cancelled: 'لغو شده',
    declined: 'رد شده',
};

const dateFormatter = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'Asia/Tehran',
});

function formatDate(date) {
    return dateFormatter.format(new Date(date + 'T12:00:00Z'));
}

function normalizeStudentNumber(value) {
    return String(value ?? '')
        .trim()
        .replace(/[۰-۹]/g, (digit) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
        .replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)));
}

function readLocalRequests() {
    const requests = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return Array.isArray(requests) ? requests : [];
}

function RequestCard({ request, incoming, onChangeStatus }) {
    const { id, ownerName, representativeNumber, date, meal, status } = request;
    const canCancel = status === 'pending' || status === 'approved';

    return (
        <article className="delegation-request" aria-label="درخواست نمایندگی">
            <dl>
                <div>
                    <dt>{incoming ? 'درخواست‌دهنده' : 'شمارهٔ دانشجویی نماینده'}</dt>
                    <dd>{incoming ? ownerName : <bdi dir="ltr">{representativeNumber}</bdi>}</dd>
                </div>
                <div>
                    <dt>روز و تاریخ</dt>
                    <dd>
                        <time dateTime={date}>{formatDate(date)}</time>
                    </dd>
                </div>
                <div>
                    <dt>وعدهٔ غذایی</dt>
                    <dd>{meal}</dd>
                </div>
            </dl>

            <p className="delegation-status" data-status={status} role="status">
                {statusLabels[status]}
                {incoming && status === 'approved' && ' · امکان دریافت غذا'}
            </p>

            {incoming && status === 'pending' && (
                <div className="delegation-actions">
                    <button
                        type="button"
                        className="login-button"
                        onClick={() => onChangeStatus(id, 'approved')}
                    >
                        تأیید
                    </button>
                    <button
                        type="button"
                        className="delegation-cancel delegation-danger"
                        onClick={() => onChangeStatus(id, 'declined')}
                    >
                        لغو
                    </button>
                </div>
            )}

            {!incoming && canCancel && (
                <div className="delegation-actions">
                    <button
                        type="button"
                        className="delegation-cancel delegation-danger"
                        onClick={() => onChangeStatus(id, 'cancelled')}
                    >
                        لغو نمایندگی
                    </button>
                </div>
            )}
        </article>
    );
}

export default function MealDelegation({ student, useServerApi = false, onBack }) {
    const ownerNumber = normalizeStudentNumber(student.studentNumber);
    const ownerName = [student.firstName, student.lastName].filter(Boolean).join(' ');
    const [days] = useState(() => getReservationWeeks().weeks.flat());
    const [requests, setRequests] = useState([]);
    const [date, setDate] = useState('');
    const [meal, setMeal] = useState('');
    const [studentNumber, setStudentNumber] = useState('');
    const [error, setError] = useState('');
    const [submitting, setSubmitting] = useState(false);

    useEffect(() => {
        let active = true;
        if (useServerApi) {
            api.getDelegations()
                .then((data) => {
                    if (active) setRequests(data.requests || []);
                })
                .catch((err) => {
                    if (active) setError(err.message);
                });
            return () => {
                active = false;
            };
        }

        function handleStorage(event) {
            if (event.key === storageKey || event.key === null) {
                try {
                    setRequests(readLocalRequests());
                } catch {
                    setError('خواندن درخواست‌های نمایندگی امکان‌پذیر نیست.');
                }
            }
        }

        window.addEventListener('storage', handleStorage);
        queueMicrotask(() => {
            if (!active) return;
            try {
                setRequests(readLocalRequests());
            } catch {
                setError('خواندن درخواست‌های نمایندگی امکان‌پذیر نیست.');
            }
        });
        return () => {
            active = false;
            window.removeEventListener('storage', handleStorage);
        };
    }, [useServerApi]);

    function updateLocalRequests(change) {
        try {
            const current = readLocalRequests();
            const next = change(current);
            localStorage.setItem(storageKey, JSON.stringify(next));
            setRequests(next);
            setError('');
            return true;
        } catch (issue) {
            setError(issue.message || 'ذخیرهٔ درخواست امکان‌پذیر نیست.');
            return false;
        }
    }

    function resetForm() {
        setDate('');
        setMeal('');
        setStudentNumber('');
        setError('');
    }

    async function submitRequest(event) {
        event.preventDefault();
        const representativeNumber = normalizeStudentNumber(studentNumber);

        if (!ownerNumber || !ownerName) {
            setError('مشخصات دانشجو در حساب کاربری کامل نیست.');
            return;
        }

        if (!date || !meal || !/^[0-9]+$/.test(representativeNumber)) {
            setError('تاریخ، وعده و شمارهٔ دانشجویی معتبر را وارد کنید.');
            return;
        }

        if (representativeNumber === ownerNumber) {
            setError('شمارهٔ نماینده باید با شمارهٔ دانشجویی شما متفاوت باشد.');
            return;
        }

        if (useServerApi) {
            setSubmitting(true);
            setError('');
            try {
                const data = await api.createDelegation({ date, meal, representativeNumber });
                setRequests((prev) => [data.request, ...prev]);
                resetForm();
            } catch (err) {
                setError(err.message);
            } finally {
                setSubmitting(false);
            }
            return;
        }

        const saved = updateLocalRequests((current) => {
            const alreadyAssigned = current.some(
                (request) =>
                    request.ownerNumber === ownerNumber &&
                    request.date === date &&
                    request.meal === meal &&
                    ['pending', 'approved'].includes(request.status)
            );

            if (alreadyAssigned) {
                throw new Error('برای این وعده یک درخواست فعال وجود دارد.');
            }

            return [
                {
                    id: crypto.randomUUID(),
                    ownerNumber,
                    ownerName,
                    representativeNumber,
                    date,
                    meal,
                    status: 'pending',
                },
                ...current,
            ];
        });

        if (saved) resetForm();
    }

    async function changeStatus(id, nextStatus) {
        if (useServerApi) {
            setError('');
            try {
                const data = await api.updateDelegation(id, nextStatus);
                setRequests((prev) => prev.map((item) => (item.id === id ? data.request : item)));
            } catch (err) {
                setError(err.message);
            }
            return;
        }

        updateLocalRequests((current) => {
            const request = current.find((item) => item.id === id);
            const ownerCanCancel =
                nextStatus === 'cancelled' &&
                request?.ownerNumber === ownerNumber &&
                ['pending', 'approved'].includes(request?.status);
            const representativeCanRespond =
                ['approved', 'declined'].includes(nextStatus) &&
                request?.representativeNumber === ownerNumber &&
                request?.status === 'pending';

            if (!ownerNumber || (!ownerCanCancel && !representativeCanRespond)) {
                setRequests(current);
                throw new Error('وضعیت درخواست تغییر کرده و این عملیات دیگر امکان‌پذیر نیست.');
            }

            return current.map((item) => (item.id === id ? { ...item, status: nextStatus } : item));
        });
    }

    const outgoing = requests.filter((request) => request.ownerNumber === ownerNumber);
    const incoming = requests.filter((request) => request.representativeNumber === ownerNumber);

    return (
        <main className="student-dashboard meal-delegation" dir="rtl" lang="fa">
            <div className="delegation-content">
                <header className="delegation-heading">
                    <h1>نماینده دریافت غذا</h1>
                    <button
                        type="button"
                        className="delegation-back"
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

                {error && (
                    <p className="delegation-error" role="alert">
                        {error}
                    </p>
                )}

                <div className="delegation-grid">
                    <section className="delegation-panel" aria-labelledby="assign-delegate">
                        <h2 id="assign-delegate">تعیین نماینده دریافت غذا</h2>

                        <form onSubmit={submitRequest}>
                            <div className="delegation-fields">
                                <label>
                                    تاریخ
                                    <select
                                        value={date}
                                        onChange={(event) => setDate(event.target.value)}
                                        required
                                    >
                                        <option value="">انتخاب تاریخ</option>
                                        {days.map((day) => (
                                            <option key={day.id} value={day.id}>
                                                {day.weekday}، {day.fullDate}
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                <label>
                                    وعدهٔ غذایی
                                    <select
                                        value={meal}
                                        onChange={(event) => setMeal(event.target.value)}
                                        required
                                    >
                                        <option value="">انتخاب وعده</option>
                                        {mealOptions.map((option) => (
                                            <option key={option} value={option}>
                                                {option}
                                            </option>
                                        ))}
                                    </select>
                                </label>

                                <label className="delegation-number">
                                    شمارهٔ دانشجویی نماینده
                                    <input
                                        type="text"
                                        inputMode="numeric"
                                        value={studentNumber}
                                        onChange={(event) => setStudentNumber(event.target.value)}
                                        placeholder="مثلاً 401654321"
                                        required
                                    />
                                </label>
                            </div>

                            <div className="delegation-actions">
                                <button className="login-button" type="submit" disabled={submitting}>
                                    {submitting ? 'در حال ثبت...' : 'تأیید'}
                                </button>
                                <button
                                    className="delegation-cancel"
                                    type="button"
                                    onClick={resetForm}
                                >
                                    لغو
                                </button>
                            </div>
                        </form>

                        {outgoing.map((request) => (
                            <RequestCard
                                key={request.id}
                                request={request}
                                onChangeStatus={changeStatus}
                            />
                        ))}
                    </section>

                    <section className="delegation-panel" aria-labelledby="accept-delegate">
                        <h2 id="accept-delegate">تأیید نمایندگی دریافت غذا</h2>

                        {incoming.length === 0 && (
                            <p className="delegation-empty">درخواستی برای شما ثبت نشده است.</p>
                        )}

                        {incoming.map((request) => (
                            <RequestCard
                                key={request.id}
                                request={request}
                                incoming
                                onChangeStatus={changeStatus}
                            />
                        ))}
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