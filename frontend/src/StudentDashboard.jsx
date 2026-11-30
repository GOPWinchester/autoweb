
import { useReducer, useState } from 'react';
import FoodReservation from './FoodReservation.jsx';
import ReservationHistory from './ReservationHistory.jsx';
import MealDelegation from './MealDelegation.jsx';
import { availableBalance, bookingReducer, formatToman, initialBooking } from './reservationModel.js';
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
        message: (
            <>
                <path d="M4 4h16v13H9l-5 4V4Z" />
                <path d="M8 9h8M8 13h5" />
            </>
        ),
        file: (
            <>
                <path d="M6 3h8l4 4v14H6z" />
                <path d="M14 3v5h5M9 12h6M9 16h6" />
            </>
        )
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
    onProfileClick
}) {
    const [notice, setNotice] = useState('');
    const [activeModule, setActiveModule] = useState(null);
    const [booking, dispatchBooking] = useReducer(bookingReducer, initialBooking);

    const firstName = student.firstName || 'نام';
    const lastName = student.lastName || 'نام خانوادگی';
    const walletBalance = Number(student.walletBalance ?? 0);

    const balance = availableBalance(walletBalance, booking.reservations);

   const handleModuleClick = (module) => {
     if (
        module.id === 'food-reservation' ||
        module.id === 'reservation-history' ||
        module.id === 'food-representative'
    ) {
        setNotice('');
        setActiveModule(module.id);
    } else {
        setNotice(`بخش «${module.title}» انتخاب شد.`);
    }

    onModuleSelect?.(module.id);
};

if (activeModule === 'food-representative') {
    return (
        <MealDelegation
            student={student}
            onBack={() => setActiveModule(null)}
        />
    );
}

if (activeModule === 'reservation-history') {
    return (
        <ReservationHistory
            reservations={booking.history}
            onBack={() => setActiveModule(null)}
        />
    );
}

if (activeModule === 'food-reservation') {
    return (
        <FoodReservation
            walletBalance={walletBalance}
            balance={balance}
            booking={booking}
            dispatch={dispatchBooking}
            onBack={() => {
                dispatchBooking({ type: 'clear-feedback' });
                setActiveModule(null);
            }}
        />
    );
}
    return (
        <main className="student-dashboard">

            {/* نوار اطلاعات دانشجو و کیف پول */}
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
                        <span className="student-welcome">
                            دانشجوی گرامی
                        </span>
                        <span className="student-name">
                            {firstName} {lastName}
                        </span>
                    </div>
                </div>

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
                        <span className="wallet-label">
                            موجودی کیف پول
                        </span>
                        <span className="wallet-amount">
                            {formatToman(balance)}
                        </span>
                    </div>
                </div>

            </header>

            {/* عنوان بخش اصلی */}
            <section className="student-content">
                <div className="section-heading">
                    <h1>خدمات دانشجویی</h1>
                    <p>برای استفاده از خدمات، بخش موردنظر را انتخاب کنید.</p>
                </div>

                {/* شش ماژول اصلی */}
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

                            <span className="module-title">
                                {module.title}
                            </span>
                        </button>
                    ))}
                </div>

                {/* پیام انتخاب ماژول */}
                <p className="module-notice" role="status">
                    {notice}
                </p>
            </section>

            {/* فوتر */}
            <footer className="student-footer">
                <span>سامانه اتوماسیون تغذیه</span>
                <span className="footer-divider">|</span>
                <span>تمامی حقوق محفوظ است.</span>
            </footer>

        </main>
    );
}

export default StudentDashboard;
