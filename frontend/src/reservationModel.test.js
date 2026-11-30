import test from 'node:test';
import assert from 'node:assert/strict';
import {
    availableBalance,
    bookingReducer,
    diningHalls,
    formatToman,
    getReservationWeeks,
    initialBooking,
    meals
} from './reservationModel.js';

test('getReservationWeeks returns two 6-day weeks and valid todayIndex', () => {
    const { weeks, todayIndex } = getReservationWeeks(new Date('2026-11-30T12:00:00Z'));
    assert.equal(weeks.length, 2);
    assert.equal(weeks[0].length, 6);
    assert.equal(weeks[1].length, 6);
    assert.ok(todayIndex >= 0 && todayIndex < 6);
});

test('bookingReducer reserves meal, updates balance, and cancels with refund', () => {
    const lunch = meals.find((m) => m.id === 'lunch');
    const chicken = lunch.foods.find((f) => f.id === 'chicken');
    const central = diningHalls.find((h) => h.id === 'central');
    const walletBalance = 38000;
    const key = '2026-11-30/lunch';

    const reservedState = bookingReducer(initialBooking, {
        type: 'reserve',
        key,
        meal: lunch,
        food: chicken,
        hall: central,
        walletBalance,
        mealDate: '2026-11-30',
        registeredAt: '2026-11-30T10:00:00Z'
    });

    assert.equal(reservedState.feedback.status, 'success');
    assert.equal(reservedState.history.length, 1);
    assert.equal(reservedState.reservations[key].code, 'R-0001');
    assert.equal(availableBalance(walletBalance, reservedState.reservations), 20000);

    const cancelledState = bookingReducer(reservedState, { type: 'cancel', key });
    assert.equal(cancelledState.reservations[key], undefined);
    assert.equal(cancelledState.history[0].cancelled, true);
    assert.equal(availableBalance(walletBalance, cancelledState.reservations), 38000);
    assert.ok(cancelledState.feedback.message.includes(formatToman(chicken.price)));
});

test('bookingReducer rejects out-of-stock food and insufficient balance', () => {
    const lunch = meals.find((m) => m.id === 'lunch');
    const ghormeh = lunch.foods.find((f) => f.id === 'ghormeh');
    const dinner = meals.find((m) => m.id === 'dinner');
    const kebab = dinner.foods.find((f) => f.id === 'kebab');
    const central = diningHalls.find((h) => h.id === 'central');

    const outOfStock = bookingReducer(initialBooking, {
        type: 'reserve',
        key: '2026-11-30/lunch',
        meal: lunch,
        food: ghormeh,
        hall: central,
        walletBalance: 100000,
        mealDate: '2026-11-30',
        registeredAt: '2026-11-30T10:00:00Z'
    });
    assert.equal(outOfStock.feedback.status, 'error');
    assert.equal(outOfStock.history.length, 0);

    const lowBalance = bookingReducer(initialBooking, {
        type: 'reserve',
        key: '2026-11-30/dinner',
        meal: dinner,
        food: kebab,
        hall: central,
        walletBalance: 38000,
        mealDate: '2026-11-30',
        registeredAt: '2026-11-30T10:00:00Z'
    });
    assert.equal(lowBalance.feedback.status, 'error');
    assert.equal(lowBalance.history.length, 0);
});
