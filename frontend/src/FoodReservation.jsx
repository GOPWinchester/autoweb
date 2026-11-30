import { useState } from 'react';
import { diningHalls, formatToman, getReservationWeeks, meals } from './reservationModel.js';
import './FoodReservation.css';

const weekLabels = ['هفته جاری', 'هفته آینده'];

function MealIcon({ meal }) {
    const paths = {
        breakfast: 'M4 10h13v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5v-3Zm13 0h2a2 2 0 0 1 0 4h-2M3 21h16M8 3v4m5-4v4',
        lunch: 'M4 3v5a3 3 0 0 0 6 0V3M7 3v18M20 21V3c-3 0-5 4-5 8v2h5',
        dinner: 'M20 15.5A8.6 8.6 0 0 1 8.5 4 8.6 8.6 0 1 0 20 15.5Z'
    };

    return (
        <span className="reservation-meal-icon">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d={paths[meal]} />
            </svg>
        </span>
    );
}

function MealCard({ meal, reservation, error, onReserve, onCancel, onEdit }) {
    const [foodId, setFoodId] = useState('');
    const [hallId, setHallId] = useState('');
    const food = meal.foods.find((option) => option.id === foodId);
    const hall = diningHalls.find((option) => option.id === hallId);

    function submit(event) {
        event.preventDefault();
        if (food && hall) onReserve(food, hall);
    }

    function cancel() {
        setFoodId('');
        setHallId('');
        onCancel();
    }

    return (
        <section className="reservation-meal" aria-labelledby={`meal-${meal.id}`}>
            <header className="reservation-meal-header">
                <MealIcon meal={meal.id} />
                <h3 id={`meal-${meal.id}`}>{meal.title}</h3>
            </header>

            {reservation ? (
                <div className="reservation-meal-details">
                    <p className="reservation-confirmed">✓ رزرو شده</p>
                    <div className="reservation-summary">
                        <strong>{reservation.foodName}</strong>
                        <span>{reservation.hallName}</span>
                        <span className="reservation-muted">{formatToman(reservation.price)}</span>
                    </div>
                    <button type="button" className="reservation-cancel" onClick={cancel}>
                        لغو رزرو
                    </button>
                </div>
            ) : (
                <form className="reservation-meal-details" onSubmit={submit}>
                    <label>
                        انتخاب غذا
                        <select value={foodId} required onChange={(event) => {
                            setFoodId(event.target.value);
                            setHallId('');
                            onEdit();
                        }}>
                            <option value="">غذا را انتخاب کنید</option>
                            {meal.foods.map((option) => (
                                <option key={option.id} value={option.id}>
                                    {option.name} — {formatToman(option.price)}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        انتخاب سلف
                        <select value={hallId} required disabled={!food} onChange={(event) => {
                            setHallId(event.target.value);
                            onEdit();
                        }}>
                            <option value="">سلف را انتخاب کنید</option>
                            {diningHalls.map((option) => (
                                <option key={option.id} value={option.id}>{option.name}</option>
                            ))}
                        </select>
                    </label>
                    {error && <p className="reservation-error" role="alert">{error}</p>}
                    <button type="submit" className="login-button reservation-submit">
                        ثبت رزرو
                    </button>
                </form>
            )}
        </section>
    );
}

export default function FoodReservation({ walletBalance, balance, booking, dispatch, onBack }) {
    const [{ weeks, todayIndex }] = useState(getReservationWeeks);
    const [weekIndex, setWeekIndex] = useState(0);
    const [dayIndex, setDayIndex] = useState(todayIndex);
    const days = weeks[weekIndex];
    const day = days[dayIndex];
    const feedback = booking.feedback;

    function clearFeedback() {
        dispatch({ type: 'clear-feedback' });
    }

    function changeWeek(index) {
        if (index === weekIndex) return;
        setWeekIndex(index);
        setDayIndex(index === 0 ? todayIndex : 0);
        clearFeedback();
    }

    return (
        <main className="student-dashboard food-reservation" dir="rtl" lang="fa">
            <div className="reservation-content">
                <header className="reservation-heading">
                    <div>
                        <h1>رزرو غذا</h1>
                        <p className="reservation-wallet">
                            موجودی کیف پول <strong aria-live="polite">{formatToman(balance)}</strong>
                        </p>
                    </div>
                    <button type="button" className="reservation-back" onClick={onBack}
                        aria-label="بازگشت به منوی اصلی" title="بازگشت به منوی اصلی">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
                            strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                            <path d="M19 12H5m7-7-7 7 7 7" />
                        </svg>
                    </button>
                </header>

                <section className="reservation-calendar" aria-label="انتخاب هفته و روز">
                    <div className="reservation-calendar-heading">
                        <div className="reservation-weeks" role="group" aria-label="هفته">
                            {weekLabels.map((label, index) => (
                                <button key={label} type="button" aria-pressed={weekIndex === index}
                                    onClick={() => changeWeek(index)}>
                                    {label}
                                </button>
                            ))}
                        </div>
                        <p className="reservation-muted">
                            {days[0].shortDate} تا {days[days.length - 1].fullDate}
                        </p>
                    </div>
                    <div className="reservation-days" role="group" aria-label="روزهای هفته">
                        {days.map((option, index) => (
                            <button key={option.id} type="button" aria-pressed={dayIndex === index}
                                onClick={() => {
                                    if (dayIndex === index) return;
                                    setDayIndex(index);
                                    clearFeedback();
                                }}>
                                <strong>{option.weekday}</strong>
                                <span>{option.shortDate}</span>
                            </button>
                        ))}
                    </div>
                </section>

                <h2 className="reservation-date">{day.weekday}، {day.fullDate}</h2>
                <div role="status">
                    {feedback?.status === 'success' && (
                        <p className="reservation-success">{feedback.message}</p>
                    )}
                </div>

                <div className="reservation-meals">
                    {meals.map((meal) => {
                        const key = `${day.id}/${meal.id}`;
                        return (
                            <MealCard key={key} meal={meal} reservation={booking.reservations[key]}
                                error={feedback?.status === 'error' && feedback.key === key ? feedback.message : ''}
                                onEdit={clearFeedback}
                                onReserve={(food, hall) => dispatch({
                                    type: 'reserve',
                                    key,
                                    meal,
                                    food,
                                    hall,
                                    walletBalance,
                                    mealDate: day.id,
                                    registeredAt: new Date().toISOString()
                                })}
                                onCancel={() => dispatch({ type: 'cancel', key })}
                            />
                        );
                    })}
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
