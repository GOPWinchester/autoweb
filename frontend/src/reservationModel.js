const timeZone = 'Asia/Tehran';
const dateParts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: 'numeric', day: 'numeric'
});
const weekdayFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone, weekday: 'long'
});
const shortDateFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone, month: 'long', day: 'numeric'
});
const fullDateFormat = new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
    timeZone, year: 'numeric', month: 'long', day: 'numeric'
});
const numberFormat = new Intl.NumberFormat('fa-IR');

export const diningHalls = [
    { id: 'central', name: 'سلف مرکزی' },
    { id: 'dorm', name: 'سلف خوابگاه' }
];

export const meals = [
    {
        id: 'breakfast',
        title: 'صبحانه',
        foods: [
            { id: 'omelet', name: 'املت', price: 8500, stock: { central: 12, dorm: 8 } },
            { id: 'bread-cheese', name: 'نان، پنیر و گردو', price: 6500, stock: { central: 15, dorm: 10 } },
            { id: 'lentils', name: 'عدسی', price: 7500, stock: { central: 8, dorm: 0 } }
        ]
    },
    {
        id: 'lunch',
        title: 'ناهار',
        foods: [
            { id: 'chicken', name: 'زرشک‌پلو با مرغ', price: 18000, stock: { central: 12, dorm: 8 } },
            { id: 'ghormeh', name: 'چلوخورشت قورمه‌سبزی', price: 16000, stock: { central: 0, dorm: 0 } },
            { id: 'lentil-rice', name: 'عدس‌پلو', price: 13500, stock: { central: 10, dorm: 7 } }
        ]
    },
    {
        id: 'dinner',
        title: 'شام',
        foods: [
            { id: 'pasta', name: 'ماکارونی', price: 11500, stock: { central: 14, dorm: 9 } },
            { id: 'kotlet', name: 'کتلت و سیب‌زمینی', price: 14000, stock: { central: 8, dorm: 0 } },
            { id: 'kebab', name: 'چلوکباب کوبیده', price: 54000, stock: { central: 8, dorm: 6 } }
        ]
    }
];

export function formatToman(amount) {
    return `${numberFormat.format(amount)} تومان`;
}

export function getReservationWeeks(now = new Date()) {
    const parts = Object.fromEntries(
        dateParts.formatToParts(now).map(({ type, value }) => [type, Number(value)])
    );
    const today = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
    const daysSinceSaturday = (today.getUTCDay() + 1) % 7;
    const weeks = [0, 1].map((week) =>
        Array.from({ length: 6 }, (_, day) => {
            const date = new Date(today);
            date.setUTCDate(today.getUTCDate() - daysSinceSaturday + week * 7 + day);
            return {
                id: date.toISOString().slice(0, 10),
                weekday: weekdayFormat.format(date),
                shortDate: shortDateFormat.format(date),
                fullDate: fullDateFormat.format(date)
            };
        })
    );

    return { weeks, todayIndex: daysSinceSaturday < 6 ? daysSinceSaturday : 0 };
}

export const initialBooking = { reservations: {}, history: [], feedback: null };

export function availableBalance(walletBalance, reservations) {
    return Object.values(reservations).reduce((balance, { price }) => balance - price, walletBalance);
}

export function bookingReducer(state, action) {
    if (action.type === 'clear-feedback') {
        return state.feedback ? { ...state, feedback: null } : state;
    }

    const { key } = action;
    if (action.type === 'cancel') {
        const reservation = state.reservations[key];
        if (!reservation) return state;

        const reservations = { ...state.reservations };
        delete reservations[key];
        return {
            reservations,
            history: state.history.map((record) =>
                record.code === reservation.code ? { ...record, cancelled: true } : record
            ),
            feedback: {
                key,
                status: 'success',
                message: `رزرو لغو شد و ${formatToman(reservation.price)} به کیف پول برگشت.`
            }
        };
    }

    if (action.type !== 'reserve' || state.reservations[key]) return state;

    const { meal, food, hall, walletBalance, mealDate, registeredAt } = action;
    const balance = availableBalance(walletBalance, state.reservations);
    let error = '';
    if (!food.stock[hall.id]) {
        error = 'موجودی این غذا در سلف انتخاب‌شده تمام شده است.';
    } else if (balance < food.price) {
        error = `موجودی کیف پول کافی نیست. کسری موجودی ${formatToman(food.price - balance)} است.`;
    }

    if (error) {
        return { ...state, feedback: { key, status: 'error', message: error } };
    }

    const reservation = {
        code: `R-${String(state.history.length + 1).padStart(4, '0')}`,
        registeredAt,
        mealDate,
        mealTitle: meal.title,
        foodName: food.name,
        hallName: hall.name,
        price: food.price
    };

    return {
        reservations: { ...state.reservations, [key]: reservation },
        history: [reservation, ...state.history],
        feedback: { key, status: 'success', message: `رزرو ${meal.title} ثبت شد.` }
    };
}
