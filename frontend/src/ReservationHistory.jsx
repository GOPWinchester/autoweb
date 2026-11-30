import { formatToman } from './reservationModel.js';
import './ReservationHistory.css';

const historyDateFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    timeZone: 'Asia/Tehran'
});

function HistoryDate({ value }) {
    return <time dateTime={value}>{historyDateFormat.format(new Date(value))}</time>;
}

export default function ReservationHistory({ reservations, onBack }) {
    return (
        <main className="student-dashboard reservation-history" dir="rtl" lang="fa">
            <div className="reservation-history-content">
                <header className="reservation-history-heading">
                    <h1 id="reservation-history-title">تاریخچه رزرو</h1>
                    <button
                        type="button"
                        className="reservation-history-back"
                        onClick={onBack}
                        aria-label="بازگشت به منوی اصلی"
                        title="بازگشت به منوی اصلی"
                    >
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M19 12H5m7-7-7 7 7 7" />
                        </svg>
                    </button>
                </header>

                {reservations.length === 0 ? (
                    <p className="reservation-history-empty" role="status">هنوز رزروی ثبت نکرده‌اید.</p>
                ) : (
                    <>
                        <div
                            className="reservation-history-scroll"
                            role="region"
                            aria-label="جدول رزروها"
                            aria-describedby="reservation-history-scroll-note"
                            tabIndex={0}
                        >
                            <table className="reservation-history-table" aria-labelledby="reservation-history-title">
                                <thead>
                                    <tr>
                                        <th scope="col">کد رزرو</th>
                                        <th scope="col">تاریخ ثبت رزرو</th>
                                        <th scope="col">نام غذا</th>
                                        <th scope="col">تاریخ و وعدهٔ غذا</th>
                                        <th scope="col">مبلغ</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {reservations.map((reservation) => (
                                        <tr key={reservation.code}>
                                            <td>
                                                <bdi className="reservation-history-code" dir="ltr">{reservation.code}</bdi>
                                                {reservation.cancelled && (
                                                    <span className="reservation-history-cancelled">لغو شده</span>
                                                )}
                                            </td>
                                            <td><HistoryDate value={reservation.registeredAt} /></td>
                                            <td><strong>{reservation.foodName}</strong></td>
                                            <td>
                                                <HistoryDate value={reservation.mealDate} />
                                                <span className="reservation-history-meal">{reservation.mealTitle}</span>
                                            </td>
                                            <td className="reservation-history-amount">{formatToman(reservation.price)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <p className="reservation-history-scroll-note" id="reservation-history-scroll-note">
                            برای دیدن همهٔ ستون‌ها، جدول را افقی بکشید.
                        </p>
                    </>
                )}
            </div>

            <footer className="student-footer">
                <span>سامانه اتوماسیون تغذیه</span>
                <span className="footer-divider">|</span>
                <span>تمامی حقوق محفوظ است.</span>
            </footer>
        </main>
    );
}
