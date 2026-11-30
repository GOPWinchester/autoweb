import { useCallback, useEffect, useReducer, useState } from 'react';
import FoodReservation from './FoodReservation.jsx';
import ReservationHistory from './ReservationHistory.jsx';
import MealDelegation from './MealDelegation.jsx';
import WalletCharge from './WalletCharge.jsx';
import { api, getAuthToken } from './api.js';
import {
    availableBalance,
    bookingReducer,
    diningHalls as defaultHalls,
    formatToman,
    initialBooking,
} from './reservationModel.js';
import './StudentDashboard.css';

const modules = [
    { id: 'food-reservation', title: 'رزرو غذا', icon: 'calendar' },
    { id: 'wallet-charge', title: 'شارژ کیف پول', icon: 'wallet' },
    { id: 'reservation-history', title: 'تاریخچه رزرو', icon: 'history' },
    { id: 'food-representative', title: 'نماینده دریافت غذا', icon: 'users' },
];

function ModuleIcon({ type }) {
    const paths = {
        calendar: (
            <>
                <rect x="3" y="5" width="18" height="16" rx="2" />
                <path d="M7 3v4M17 3v4M3 10h18" />
                <path d="M8 14h2M14 14h2M8 17h2" />
            </>
        ),
        wallet: (
            <>
                <rect x="3" y="5" width="18" height="15" rx="2" />
                <path d="M3 9h18M16 14h2" />
                <path d="M3 5l2-2h13" />
            </>
        ),
        history: (
            <>
                <path d="M3 11a9 9 0 1 1 2.6 6.4" />
                <path d="M3 4v7h7M12 7v5l3 2" />
            </>
        ),
        users: (
            <>
                <circle cx="9" cy="8" r="3" />
                <path d="M3 20c0-3.3 2.5-5.5 6-5.5s6 2.2 6 5.5" />
                <path d="M16 5.5a3 3 0 0 1 0 5.8M18 14c2 .8 3 2.7 3 5" />
            </>
        ),
    };

    return (
        <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
        >
            {paths[type]}
        </svg>
    );
}

function StudentDashboard({
    student = {},
    onModuleSelect,
    onProfileClick,
    onBalanceChange,
    onLogout,
    previewOnly = false,
}) {
    const useServerApi = !previewOnly && Boolean(getAuthToken());
    const [notice, setNotice] = useState('');
    const [activeModule, setActiveModule] = useState(null);
    const [booking, dispatchBooking] = useReducer(bookingReducer, initialBooking);

    const [serverBalance, setServerBalance] = useState(Number(student.walletBalance ?? 0));
    const [serverSchedule, setServerSchedule] = useState(null);
    const [serverHalls, setServerHalls] = useState(defaultHalls);
    const [serverReservations, setServerReservations] = useState({});
    const [serverHistory, setServerHistory] = useState([]);
    const [serverFeedback, setServerFeedback] = useState(null);
    const [loadingSchedule, setLoadingSchedule] = useState(useServerApi);

    const firstName = student.firstName || 'نام';
    const lastName = student.lastName || 'نام خانوادگی';
    const walletBalance = Number(student.walletBalance ?? 0);

    const syncBalance = useCallback(
        (nextBalance) => {
            setServerBalance(nextBalance);
            onBalanceChange?.(nextBalance);
        },
        [onBalanceChange]
    );

    const applyScheduleData = useCallback(
        (data) => {
            syncBalance(data.walletBalance);
            setServerHalls(data.diningHalls || defaultHalls);
            setServerSchedule(data.scheduleByDay || {});
            setServerReservations(data.reservations || {});
            setServerHistory(data.history || []);
        },
        [syncBalance]
    );

    const loadSchedule = useCallback(async () => {
        if (!useServerApi) return;
        setLoadingSchedule(true);
        try {
            applyScheduleData(await api.getSchedule());
        } catch (err) {
            setNotice(err.message);
        } finally {
            setLoadingSchedule(false);
        }
    }, [useServerApi, applyScheduleData]);

    useEffect(() => {
        if (!useServerApi) return undefined;
        let active = true;
        api.getSchedule()
            .then((data) => {
                if (active) applyScheduleData(data);
            })
            .catch((err) => {
                if (active) setNotice(err.message);
            })
            .finally(() => {
                if (active) setLoadingSchedule(false);
            });
        return () => {
            active = false;
        };
    }, [useServerApi, applyScheduleData]);

    const balance = useServerApi
        ? serverBalance
        : availableBalance(walletBalance, booking.reservations);

    const handleServerReserve = async ({ key, meal, food, hall, mealDate }) => {
        setServerFeedback(null);
        try {
            const data = await api.createReservation({
                mealDate,
                mealType: meal.id,
                foodId: food.id,
                hallId: hall.id,
            });
            syncBalance(data.walletBalance);
            setServerReservations((prev) => ({ ...prev, [key]: data.reservation }));
            setServerHistory((prev) => [data.reservation, ...prev]);
            setServerSchedule((prev) => {
                if (!prev?.[mealDate]) return prev;
                return {
                    ...prev,
                    [mealDate]: prev[mealDate].map((m) =>
                        m.id !== meal.id
                            ? m
                            : {
                                  ...m,
                                  foods: m.foods.map((f) =>
                                      f.id !== food.id
                                          ? f
                                          : { ...f, stock: { ...f.stock, [hall.id]: data.remainingStock } }
                                  ),
                              }
                    ),
                };
            });
            setServerFeedback({ key, status: 'success', message: data.message });
        } catch (err) {
            setServerFeedback({ key, status: 'error', message: err.message });
        }
    };

    const handleServerCancel = async (key) => {
        const reservation = serverReservations[key];
        if (!reservation) return;
        setServerFeedback(null);
        try {
            const data = await api.cancelReservation(reservation.code);
            syncBalance(data.walletBalance);
            setServerReservations((prev) => {
                const next = { ...prev };
                delete next[key];
                return next;
            });
            setServerHistory((prev) =>
                prev.map((item) => (item.code === reservation.code ? data.reservation : item))
            );
            setServerFeedback({ key, status: 'success', message: data.message });
            loadSchedule();
        } catch (err) {
            setServerFeedback({ key, status: 'error', message: err.message });
        }
    };

    const handleModuleClick = (module) => {
        setNotice('');
        setActiveModule(module.id);
        onModuleSelect?.(module.id);
    };

    if (activeModule === 'wallet-charge') {
        return (
            <WalletCharge
                balance={balance}
                onBalanceUpdate={syncBalance}
                onBack={() => setActiveModule(null)}
            />
        );
    }

    if (activeModule === 'food-representative') {
        return (
            <MealDelegation
                student={student}
                useServerApi={useServerApi}
                onBack={() => setActiveModule(null)}
            />
        );
    }

    if (activeModule === 'reservation-history') {
        return (
            <ReservationHistory
                reservations={useServerApi ? serverHistory : booking.history}
                onBack={() => setActiveModule(null)}
            />
        );
    }

    if (activeModule === 'food-reservation') {
        return (
            <FoodReservation
                walletBalance={walletBalance}
                balance={balance}
                booking={
                    useServerApi
                        ? {
                              reservations: serverReservations,
                              history: serverHistory,
                              feedback: serverFeedback,
                          }
                        : booking
                }
                scheduleByDay={useServerApi ? serverSchedule : null}
                halls={useServerApi ? serverHalls : defaultHalls}
                loading={useServerApi ? loadingSchedule : false}
                dispatch={dispatchBooking}
                onReserveApi={useServerApi ? handleServerReserve : null}
                onCancelApi={useServerApi ? handleServerCancel : null}
                onClearFeedbackApi={useServerApi ? () => setServerFeedback(null) : null}
                onBack={() => {
                    if (useServerApi) setServerFeedback(null);
                    else dispatchBooking({ type: 'clear-feedback' });
                    setActiveModule(null);
                }}
            />
        );
    }

    return (
        <main className="student-dashboard">
            <header className="student-topbar">
                <div className="student-profile">
                    <button
                        type="button"
                        className="profile-icon"
                        onClick={onProfileClick}
                        aria-label="اطلاعات حساب کاربری"
                        title="اطلاعات حساب کاربری"
                    >
                        <svg
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="1.8"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        >
                            <circle cx="12" cy="8" r="4" />
                            <path d="M4 21c0-4.2 3.2-7 8-7s8 2.8 8 7" />
                        </svg>
                    </button>

                    <div className="student-info">
                        <span className="student-welcome">دانشجوی گرامی</span>
                        <span className="student-name">
                            {firstName} {lastName}
                        </span>
                    </div>
                </div>

                <div className="topbar-actions">
                    <div className="student-wallet">
                        <div className="wallet-icon">
                            <svg
                                viewBox="0 0 24 24"
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                            >
                                <rect x="2.5" y="5" width="19" height="15" rx="2" />
                                <path d="M2.5 9h19M16 14h2" />
                                <path d="M5 5V3h14" />
                            </svg>
                        </div>

                        <div className="wallet-info">
                            <span className="wallet-label">موجودی کیف پول</span>
                            <span className="wallet-amount">{formatToman(balance)}</span>
                        </div>
                    </div>

                    {onLogout && (
                        <button type="button" className="topbar-logout" onClick={onLogout}>
                            خروج
                        </button>
                    )}
                </div>
            </header>

            <section className="student-content">
                <div className="section-heading">
                    <h1>خدمات دانشجویی</h1>
                    <p>برای استفاده از خدمات، بخش موردنظر را انتخاب کنید.</p>
                </div>

                <div className="student-modules">
                    {modules.map((module) => (
                        <button
                            type="button"
                            className="module-card"
                            key={module.id}
                            onClick={() => handleModuleClick(module)}
                        >
                            <span className="module-icon">
                                <ModuleIcon type={module.icon} />
                            </span>

                            <span className="module-title">{module.title}</span>
                        </button>
                    ))}
                </div>

                <p className="module-notice" role="status">
                    {notice}
                </p>
            </section>

            <footer className="student-footer">
                <span>سامانه اتوماسیون تغذیه</span>
                <span className="footer-divider">|</span>
                <span>تمامی حقوق محفوظ است.</span>
            </footer>
        </main>
    );
}

export default StudentDashboard;
