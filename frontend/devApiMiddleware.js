import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const defaultDbPath = path.resolve(__dirname, '../backend/dev_preview.sqlite3');

const MEAL_LABELS = {
    breakfast: 'صبحانه',
    lunch: 'ناهار',
    dinner: 'شام',
};

const MOVEMENT_LABELS = {
    in: 'ورود کالا',
    out: 'خروج کالا',
};

const SUPPLY_STATUS_LABELS = {
    pending: 'در انتظار بررسی',
    approved: 'تأیید شده',
    delivered: 'تحویل شده',
};

const WALLET_KIND_LABELS = {
    topup: 'شارژ',
    reservation: 'رزرو',
    refund: 'بازگشت وجه',
    penalty: 'جریمه',
};

function normalizeDigits(value) {
    return String(value ?? '')
        .trim()
        .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
        .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return `scrypt$${salt}$${derived}`;
}

function verifyPassword(password, stored) {
    const parts = String(stored || '').split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const [, salt, hexHash] = parts;
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(hexHash, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
}

function hashToken(raw) {
    return crypto.createHash('sha256').update(raw).digest('hex');
}

function getTehranDateIso(offsetDays = 0) {
    const fmt = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tehran',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    });
    const parts = Object.fromEntries(fmt.formatToParts(new Date()).map((p) => [p.type, Number(p.value)]));
    const utc = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
    utc.setUTCDate(utc.getUTCDate() + offsetDays);
    return utc.toISOString().slice(0, 10);
}

function getTwoWeekDates() {
    const todayIso = getTehranDateIso(0);
    const today = new Date(`${todayIso}T12:00:00Z`);
    const daysSinceSaturday = (today.getUTCDay() + 1) % 7;
    const dates = [];
    for (let week = 0; week < 2; week += 1) {
        for (let day = 0; day < 6; day += 1) {
            const d = new Date(today);
            d.setUTCDate(today.getUTCDate() - daysSinceSaturday + week * 7 + day);
            dates.push(d.toISOString().slice(0, 10));
        }
    }
    return dates;
}

export function createNutritionApiStore(dbPath = defaultDbPath) {
    const db = new DatabaseSync(dbPath);
    db.exec('PRAGMA foreign_keys = ON;');

    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            first_name TEXT NOT NULL DEFAULT '',
            last_name TEXT NOT NULL DEFAULT '',
            email TEXT NOT NULL DEFAULT '',
            role TEXT NOT NULL DEFAULT 'student',
            student_number TEXT UNIQUE,
            balance INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS auth_tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            token_hash TEXT NOT NULL UNIQUE,
            remember_me INTEGER NOT NULL DEFAULT 0,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS dining_halls (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS food_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            meal_type TEXT NOT NULL,
            default_price INTEGER NOT NULL,
            is_active INTEGER NOT NULL DEFAULT 1
        );
        CREATE TABLE IF NOT EXISTS meal_options (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            day TEXT NOT NULL,
            meal_type TEXT NOT NULL,
            variant TEXT NOT NULL,
            title TEXT NOT NULL,
            hall_id INTEGER NOT NULL REFERENCES dining_halls(id),
            price INTEGER NOT NULL,
            stock INTEGER NOT NULL DEFAULT 10,
            is_active INTEGER NOT NULL DEFAULT 1,
            UNIQUE(day, meal_type, variant, hall_id)
        );
        CREATE TABLE IF NOT EXISTS reservations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT UNIQUE,
            user_id INTEGER NOT NULL REFERENCES users(id),
            option_id INTEGER NOT NULL REFERENCES meal_options(id),
            hall_id INTEGER NOT NULL REFERENCES dining_halls(id),
            day TEXT NOT NULL,
            meal_type TEXT NOT NULL,
            price_paid INTEGER NOT NULL,
            status TEXT NOT NULL DEFAULT 'reserved',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS wallet_entries (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL REFERENCES users(id),
            kind TEXT NOT NULL,
            amount INTEGER NOT NULL,
            balance_after INTEGER NOT NULL,
            entry_key TEXT NOT NULL UNIQUE,
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS meal_delegations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            owner_id INTEGER NOT NULL REFERENCES users(id),
            representative_id INTEGER REFERENCES users(id),
            representative_number TEXT NOT NULL,
            day TEXT NOT NULL,
            meal TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending',
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS inventory_items (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL UNIQUE,
            unit TEXT NOT NULL DEFAULT 'کیلوگرم',
            quantity REAL NOT NULL DEFAULT 0,
            min_threshold REAL NOT NULL DEFAULT 10,
            updated_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS stock_movements (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER NOT NULL REFERENCES inventory_items(id),
            movement_type TEXT NOT NULL,
            quantity REAL NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            created_by INTEGER NOT NULL REFERENCES users(id),
            created_at TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS supply_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id INTEGER NOT NULL REFERENCES inventory_items(id),
            quantity REAL NOT NULL,
            note TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending',
            requested_by INTEGER NOT NULL REFERENCES users(id),
            created_at TEXT NOT NULL
        );
    `);

    function ensureSeeded() {
        const now = new Date().toISOString();
        const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
        if (userCount === 0) {
            const defaultPassword = process.env.SEED_DEFAULT_PASSWORD || '123456';
            const insertUser = db.prepare(`
                INSERT INTO users (username, password_hash, first_name, last_name, email, role, student_number, balance, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            `);
            insertUser.run('student1', hashPassword(defaultPassword), 'کیارش', 'حیدری', 'student1@example.edu', 'student', '401123456', 38000, now);
            insertUser.run('student2', hashPassword(defaultPassword), 'سارا', 'احمدی', 'student2@example.edu', 'student', '401654321', 52000, now);
            insertUser.run('manager', hashPassword(defaultPassword), 'رضا', 'محمدی', 'manager@example.edu', 'manager', null, 0, now);
            insertUser.run('warehouse', hashPassword(defaultPassword), 'مهدی', 'کریمی', 'warehouse@example.edu', 'warehouse', null, 0, now);
        }

        const hallCount = db.prepare('SELECT COUNT(*) AS count FROM dining_halls').get().count;
        if (hallCount === 0) {
            const insertHall = db.prepare('INSERT INTO dining_halls (code, name) VALUES (?, ?)');
            insertHall.run('central', 'سلف مرکزی');
            insertHall.run('dorm', 'سلف خوابگاه');
        }

        const foodCount = db.prepare('SELECT COUNT(*) AS count FROM food_items').get().count;
        if (foodCount === 0) {
            const insertFood = db.prepare(
                'INSERT INTO food_items (code, name, meal_type, default_price) VALUES (?, ?, ?, ?)'
            );
            const defaults = [
                ['omelet', 'املت', 'breakfast', 8500],
                ['bread-cheese', 'نان، پنیر و گردو', 'breakfast', 6500],
                ['lentils', 'عدسی', 'breakfast', 7500],
                ['chicken', 'زرشک‌پلو با مرغ', 'lunch', 18000],
                ['ghormeh', 'چلوخورشت قورمه‌سبزی', 'lunch', 16000],
                ['lentil-rice', 'عدس‌پلو', 'lunch', 13500],
                ['pasta', 'ماکارونی', 'dinner', 11500],
                ['kotlet', 'کتلت و سیب‌زمینی', 'dinner', 14000],
                ['kebab', 'چلوکباب کوبیده', 'dinner', 54000],
            ];
            for (const row of defaults) insertFood.run(...row);
        }

        const invCount = db.prepare('SELECT COUNT(*) AS count FROM inventory_items').get().count;
        if (invCount === 0) {
            const insertInv = db.prepare(
                'INSERT INTO inventory_items (name, unit, quantity, min_threshold, updated_at) VALUES (?, ?, ?, ?, ?)'
            );
            insertInv.run('برنج ایرانی', 'کیلوگرم', 180, 50, now);
            insertInv.run('مرغ تازه', 'کیلوگرم', 45, 40, now);
            insertInv.run('روغن خوراکی', 'لیتر', 22, 25, now);
            insertInv.run('عدس', 'کیلوگرم', 35, 15, now);
            insertInv.run('ماکارونی', 'بسته', 90, 30, now);
        }

        ensureTwoWeekOptions();
    }

    function ensureTwoWeekOptions() {
        const halls = db.prepare('SELECT id, code FROM dining_halls WHERE is_active = 1').all();
        const foods = db.prepare('SELECT code, name, meal_type, default_price FROM food_items WHERE is_active = 1').all();
        const defaultStocks = {
            'omelet:central': 12, 'omelet:dorm': 8,
            'bread-cheese:central': 15, 'bread-cheese:dorm': 10,
            'lentils:central': 8, 'lentils:dorm': 0,
            'chicken:central': 12, 'chicken:dorm': 8,
            'ghormeh:central': 0, 'ghormeh:dorm': 0,
            'lentil-rice:central': 10, 'lentil-rice:dorm': 7,
            'pasta:central': 14, 'pasta:dorm': 9,
            'kotlet:central': 8, 'kotlet:dorm': 0,
            'kebab:central': 8, 'kebab:dorm': 6,
        };
        const hasDay = db.prepare('SELECT COUNT(*) AS count FROM meal_options WHERE day = ?');
        const insertOpt = db.prepare(`
            INSERT OR IGNORE INTO meal_options (day, meal_type, variant, title, hall_id, price, stock)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        `);
        for (const day of getTwoWeekDates()) {
            if (hasDay.get(day).count > 0) continue;
            for (const food of foods) {
                for (const hall of halls) {
                    const stock = defaultStocks[`${food.code}:${hall.code}`] ?? 10;
                    insertOpt.run(day, food.meal_type, food.code, food.name, hall.id, food.default_price, stock);
                }
            }
        }
    }

    function userProfile(row) {
        return {
            id: row.id,
            username: row.username,
            firstName: row.first_name || row.username,
            lastName: row.last_name || '',
            email: row.email || '',
            role: row.role,
            studentNumber: row.student_number || '',
            walletBalance: Number(row.balance),
        };
    }

    function issueToken(userId, rememberMe = false) {
        const raw = crypto.randomBytes(32).toString('base64url');
        const days = rememberMe ? 30 : 7;
        const expiresAt = new Date(Date.now() + days * 86400_000).toISOString();
        db.prepare(
            'INSERT INTO auth_tokens (user_id, token_hash, remember_me, expires_at, created_at) VALUES (?, ?, ?, ?, ?)'
        ).run(userId, hashToken(raw), rememberMe ? 1 : 0, expiresAt, new Date().toISOString());
        return raw;
    }

    function getAuthUser(authHeader) {
        if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
        const raw = authHeader.slice(7).trim();
        if (!raw) return null;
        const tokenRow = db
            .prepare('SELECT user_id, expires_at FROM auth_tokens WHERE token_hash = ?')
            .get(hashToken(raw));
        if (!tokenRow || new Date(tokenRow.expires_at).getTime() <= Date.now()) return null;
        return db.prepare('SELECT * FROM users WHERE id = ? AND is_active = 1').get(tokenRow.user_id) || null;
    }

    function serializeReservation(row) {
        return {
            id: row.id,
            code: row.code,
            key: `${row.day}/${row.meal_type}`,
            registeredAt: row.created_at,
            mealDate: row.day,
            mealType: row.meal_type,
            mealTitle: MEAL_LABELS[row.meal_type] || row.meal_type,
            foodName: row.food_name,
            hallName: row.hall_name,
            price: Number(row.price_paid),
            status: row.status,
            cancelled: row.status === 'cancelled',
            studentName: `${row.first_name || ''} ${row.last_name || ''}`.trim() || row.username || '',
            studentNumber: row.student_number || '',
        };
    }

    function serializeDelegation(row) {
        return {
            id: String(row.id),
            ownerNumber: row.owner_number || '',
            ownerName: `${row.owner_first_name || ''} ${row.owner_last_name || ''}`.trim() || row.owner_username || '',
            representativeNumber: row.representative_number,
            date: row.day,
            meal: row.meal,
            status: row.status,
            createdAt: row.created_at,
        };
    }

    function serializeInventory(row) {
        return {
            id: row.id,
            name: row.name,
            unit: row.unit,
            quantity: Number(row.quantity),
            minThreshold: Number(row.min_threshold),
            lowStock: Number(row.quantity) <= Number(row.min_threshold),
            updatedAt: row.updated_at,
        };
    }

    ensureSeeded();

    function handle(method, urlPath, body, headers = {}) {
        const cleanPath = urlPath.split('?')[0].replace(/\/+$/, '') || '/';
        const authHeader = headers.authorization || headers.Authorization || '';

        if (cleanPath === '/api/auth/login' && method === 'POST') {
            const username = String(body?.username || '').trim();
            const password = String(body?.password || '');
            const rememberMe = Boolean(body?.rememberMe);
            if (!username || !password) {
                return { status: 400, data: { error: 'نام کاربری و رمز عبور الزامی است.' } };
            }
            const normalized = normalizeDigits(username);
            const user =
                db.prepare('SELECT * FROM users WHERE username = ? AND is_active = 1').get(username) ||
                db.prepare('SELECT * FROM users WHERE student_number = ? AND is_active = 1').get(normalized);
            if (!user || !verifyPassword(password, user.password_hash)) {
                return { status: 401, data: { error: 'نام کاربری یا رمز عبور نادرست است.' } };
            }
            const token = issueToken(user.id, rememberMe);
            return { status: 200, data: { token, user: userProfile(user) } };
        }

        if (cleanPath === '/api/auth/register' && method === 'POST') {
            const username = String(body?.username || '').trim();
            const password = String(body?.password || '');
            const firstName = String(body?.firstName || '').trim();
            const lastName = String(body?.lastName || '').trim();
            const email = String(body?.email || '').trim();
            const studentNumber = normalizeDigits(body?.studentNumber || '');
            if (username.length < 3) {
                return { status: 400, data: { error: 'نام کاربری باید حداقل ۳ کاراکتر باشد.' } };
            }
            if (password.length < 6) {
                return { status: 400, data: { error: 'رمز عبور باید حداقل ۶ کاراکتر باشد.' } };
            }
            if (!firstName || !lastName) {
                return { status: 400, data: { error: 'نام و نام خانوادگی الزامی است.' } };
            }
            if (!/^[0-9]+$/.test(studentNumber)) {
                return { status: 400, data: { error: 'شماره دانشجویی معتبر (فقط عدد) وارد کنید.' } };
            }
            if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
                return { status: 409, data: { error: 'این نام کاربری قبلاً ثبت شده است.' } };
            }
            if (db.prepare('SELECT id FROM users WHERE student_number = ?').get(studentNumber)) {
                return { status: 409, data: { error: 'این شماره دانشجویی قبلاً ثبت شده است.' } };
            }
            const result = db.prepare(`
                INSERT INTO users (username, password_hash, first_name, last_name, email, role, student_number, balance, created_at)
                VALUES (?, ?, ?, ?, ?, 'student', ?, 0, ?)
            `).run(username, hashPassword(password), firstName, lastName, email, studentNumber, new Date().toISOString());
            const user = db.prepare('SELECT * FROM users WHERE id = ?').get(result.lastInsertRowid);
            const token = issueToken(user.id, false);
            return { status: 201, data: { token, user: userProfile(user) } };
        }

        const user = getAuthUser(authHeader);
        if (!user) {
            return { status: 401, data: { error: 'ابتدا وارد حساب کاربری خود شوید.' } };
        }

        if (cleanPath === '/api/auth/logout' && method === 'POST') {
            if (authHeader.startsWith('Bearer ')) {
                db.prepare('DELETE FROM auth_tokens WHERE token_hash = ?').run(hashToken(authHeader.slice(7).trim()));
            }
            return { status: 200, data: { message: 'خروج با موفقیت انجام شد.' } };
        }

        if (cleanPath === '/api/auth/me' && method === 'GET') {
            return { status: 200, data: { user: userProfile(user) } };
        }

        if (cleanPath === '/api/auth/users') {
            if (user.role !== 'manager') {
                return { status: 403, data: { error: 'شما مجوز دسترسی به این بخش را ندارید.' } };
            }
            if (method === 'GET') {
                const users = db.prepare('SELECT * FROM users ORDER BY id ASC').all().map(userProfile);
                return { status: 200, data: { users } };
            }
            if (method === 'POST') {
                const username = String(body?.username || '').trim();
                const password = String(body?.password || '');
                const firstName = String(body?.firstName || '').trim();
                const lastName = String(body?.lastName || '').trim();
                const email = String(body?.email || '').trim();
                const role = String(body?.role || 'student').trim();
                const studentNumber = normalizeDigits(body?.studentNumber || '') || null;
                const walletBalance = Number(normalizeDigits(body?.walletBalance ?? 0));
                if (!['student', 'manager', 'warehouse'].includes(role)) {
                    return { status: 400, data: { error: 'نقش کاربری نامعتبر است.' } };
                }
                if (!username || password.length < 6 || !firstName) {
                    return { status: 400, data: { error: 'نام کاربری، نام و رمز عبور (حداقل ۶ کاراکتر) الزامی است.' } };
                }
                if (!Number.isFinite(walletBalance) || walletBalance < 0) {
                    return { status: 400, data: { error: 'مبلغ موجودی نامعتبر است.' } };
                }
                if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
                    return { status: 409, data: { error: 'نام کاربری تکراری است.' } };
                }
                if (studentNumber && db.prepare('SELECT id FROM users WHERE student_number = ?').get(studentNumber)) {
                    return { status: 409, data: { error: 'شماره دانشجویی تکراری است.' } };
                }
                const res = db.prepare(`
                    INSERT INTO users (username, password_hash, first_name, last_name, email, role, student_number, balance, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                `).run(username, hashPassword(password), firstName, lastName, email, role, studentNumber, Math.trunc(walletBalance), new Date().toISOString());
                const created = db.prepare('SELECT * FROM users WHERE id = ?').get(res.lastInsertRowid);
                return { status: 201, data: { user: userProfile(created) } };
            }
        }

        if (cleanPath === '/api/meals/schedule' && method === 'GET') {
            ensureTwoWeekOptions();
            const halls = db.prepare('SELECT code AS id, name FROM dining_halls WHERE is_active = 1 ORDER BY id ASC').all();
            const days = getTwoWeekDates();
            const placeholders = days.map(() => '?').join(',');
            const options = db.prepare(`
                SELECT mo.id, mo.day, mo.meal_type, mo.variant, mo.title, mo.price, mo.stock, dh.code AS hall_code
                FROM meal_options mo
                JOIN dining_halls dh ON dh.id = mo.hall_id
                WHERE mo.day IN (${placeholders}) AND mo.is_active = 1
                ORDER BY mo.day ASC, mo.meal_type ASC, mo.id ASC
            `).all(...days);

            const byDay = {};
            for (const opt of options) {
                if (!byDay[opt.day]) byDay[opt.day] = { breakfast: {}, lunch: {}, dinner: {} };
                const bucket = byDay[opt.day][opt.meal_type];
                if (!bucket[opt.variant]) {
                    bucket[opt.variant] = {
                        id: opt.variant,
                        name: opt.title,
                        price: Number(opt.price),
                        stock: {},
                        optionIds: {},
                    };
                }
                bucket[opt.variant].stock[opt.hall_code] = Number(opt.stock);
                bucket[opt.variant].optionIds[opt.hall_code] = opt.id;
            }

            const scheduleByDay = {};
            for (const [day, mMap] of Object.entries(byDay)) {
                scheduleByDay[day] = ['breakfast', 'lunch', 'dinner'].map((mealId) => ({
                    id: mealId,
                    title: MEAL_LABELS[mealId],
                    foods: Object.values(mMap[mealId]),
                }));
            }

            const rows = db.prepare(`
                SELECT r.*, mo.title AS food_name, dh.name AS hall_name, u.first_name, u.last_name, u.username, u.student_number
                FROM reservations r
                JOIN meal_options mo ON mo.id = r.option_id
                JOIN dining_halls dh ON dh.id = r.hall_id
                JOIN users u ON u.id = r.user_id
                WHERE r.user_id = ?
                ORDER BY r.id DESC
            `).all(user.id);

            const history = rows.map(serializeReservation);
            const reservations = {};
            for (const item of history) {
                if (!item.cancelled) reservations[item.key] = item;
            }

            return {
                status: 200,
                data: {
                    walletBalance: Number(user.balance),
                    diningHalls: halls,
                    scheduleByDay,
                    reservations,
                    history,
                },
            };
        }

        if (cleanPath === '/api/meals/reservations' && method === 'POST') {
            const mealDate = String(body?.mealDate || '').trim();
            const mealType = String(body?.mealType || '').trim();
            const foodId = String(body?.foodId || '').trim();
            const hallId = String(body?.hallId || '').trim();

            if (!/^\d{4}-\d{2}-\d{2}$/.test(mealDate) || !MEAL_LABELS[mealType]) {
                return { status: 400, data: { error: 'تاریخ یا وعده غذایی نامعتبر است.' } };
            }
            const hall = db.prepare('SELECT * FROM dining_halls WHERE code = ? AND is_active = 1').get(hallId);
            if (!hall) return { status: 400, data: { error: 'سلف انتخاب‌شده معتبر نیست.' } };

            const option = db.prepare(`
                SELECT * FROM meal_options
                WHERE day = ? AND meal_type = ? AND variant = ? AND hall_id = ? AND is_active = 1
            `).get(mealDate, mealType, foodId, hall.id);
            if (!option) return { status: 404, data: { error: 'گزینه غذایی انتخاب‌شده در این روز موجود نیست.' } };

            const duplicate = db.prepare(`
                SELECT id FROM reservations
                WHERE user_id = ? AND day = ? AND meal_type = ? AND status != 'cancelled'
            `).get(user.id, mealDate, mealType);
            if (duplicate) return { status: 409, data: { error: 'برای این وعده قبلاً رزرو ثبت شده است.' } };

            if (Number(option.stock) <= 0) {
                return { status: 400, data: { error: 'موجودی این غذا در سلف انتخاب‌شده تمام شده است.' } };
            }
            if (Number(user.balance) < Number(option.price)) {
                const deficit = Number(option.price) - Number(user.balance);
                return {
                    status: 400,
                    data: { error: `موجودی کیف پول کافی نیست. کسری موجودی ${new Intl.NumberFormat('fa-IR').format(deficit)} تومان است.` },
                };
            }

            const now = new Date().toISOString();
            db.exec('BEGIN IMMEDIATE');
            try {
                const insertRes = db.prepare(`
                    INSERT INTO reservations (user_id, option_id, hall_id, day, meal_type, price_paid, status, created_at)
                    VALUES (?, ?, ?, ?, ?, ?, 'reserved', ?)
                `).run(user.id, option.id, hall.id, mealDate, mealType, option.price, now);
                const resId = Number(insertRes.lastInsertRowid);
                const code = `R-${String(resId).padStart(4, '0')}`;
                db.prepare('UPDATE reservations SET code = ? WHERE id = ?').run(code, resId);
                db.prepare('UPDATE meal_options SET stock = stock - 1 WHERE id = ?').run(option.id);
                const newBalance = Number(user.balance) - Number(option.price);
                db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, user.id);
                db.prepare(`
                    INSERT INTO wallet_entries (user_id, kind, amount, balance_after, entry_key, created_at)
                    VALUES (?, 'reservation', ?, ?, ?, ?)
                `).run(user.id, -Number(option.price), newBalance, `reservation:${resId}`, now);
                db.exec('COMMIT');

                const fullRow = db.prepare(`
                    SELECT r.*, mo.title AS food_name, dh.name AS hall_name, u.first_name, u.last_name, u.username, u.student_number
                    FROM reservations r
                    JOIN meal_options mo ON mo.id = r.option_id
                    JOIN dining_halls dh ON dh.id = r.hall_id
                    JOIN users u ON u.id = r.user_id
                    WHERE r.id = ?
                `).get(resId);
                return {
                    status: 201,
                    data: {
                        reservation: serializeReservation(fullRow),
                        walletBalance: newBalance,
                        remainingStock: Number(option.stock) - 1,
                        message: `رزرو ${MEAL_LABELS[mealType]} ثبت شد.`,
                    },
                };
            } catch (err) {
                db.exec('ROLLBACK');
                throw err;
            }
        }

        const cancelMatch = cleanPath.match(/^\/api\/meals\/reservations\/([^/]+)\/cancel$/);
        if (cancelMatch && method === 'POST') {
            const code = decodeURIComponent(cancelMatch[1]);
            const row = db.prepare('SELECT * FROM reservations WHERE code = ? AND user_id = ?').get(code, user.id);
            if (!row) return { status: 404, data: { error: 'رزرو موردنظر یافت نشد.' } };
            if (row.status === 'cancelled') return { status: 400, data: { error: 'این رزرو قبلاً لغو شده است.' } };

            const now = new Date().toISOString();
            db.exec('BEGIN IMMEDIATE');
            try {
                db.prepare("UPDATE reservations SET status = 'cancelled' WHERE id = ?").run(row.id);
                db.prepare('UPDATE meal_options SET stock = stock + 1 WHERE id = ?').run(row.option_id);
                const newBalance = Number(user.balance) + Number(row.price_paid);
                db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, user.id);
                db.prepare(`
                    INSERT INTO wallet_entries (user_id, kind, amount, balance_after, entry_key, created_at)
                    VALUES (?, 'refund', ?, ?, ?, ?)
                `).run(user.id, Number(row.price_paid), newBalance, `refund:${row.id}`, now);
                db.exec('COMMIT');

                const updatedOption = db.prepare('SELECT stock FROM meal_options WHERE id = ?').get(row.option_id);
                const fullRow = db.prepare(`
                    SELECT r.*, mo.title AS food_name, dh.name AS hall_name, u.first_name, u.last_name, u.username, u.student_number
                    FROM reservations r
                    JOIN meal_options mo ON mo.id = r.option_id
                    JOIN dining_halls dh ON dh.id = r.hall_id
                    JOIN users u ON u.id = r.user_id
                    WHERE r.id = ?
                `).get(row.id);
                return {
                    status: 200,
                    data: {
                        reservation: serializeReservation(fullRow),
                        walletBalance: newBalance,
                        remainingStock: Number(updatedOption.stock),
                        message: `رزرو لغو شد و ${new Intl.NumberFormat('fa-IR').format(row.price_paid)} تومان به کیف پول برگشت.`,
                    },
                };
            } catch (err) {
                db.exec('ROLLBACK');
                throw err;
            }
        }

        if (cleanPath === '/api/meals/reservations/history' && method === 'GET') {
            const rows = db.prepare(`
                SELECT r.*, mo.title AS food_name, dh.name AS hall_name, u.first_name, u.last_name, u.username, u.student_number
                FROM reservations r
                JOIN meal_options mo ON mo.id = r.option_id
                JOIN dining_halls dh ON dh.id = r.hall_id
                JOIN users u ON u.id = r.user_id
                WHERE r.user_id = ?
                ORDER BY r.id DESC
            `).all(user.id);
            return { status: 200, data: { history: rows.map(serializeReservation) } };
        }

        if (cleanPath === '/api/wallet' && method === 'GET') {
            const entries = db.prepare(`
                SELECT * FROM wallet_entries WHERE user_id = ? ORDER BY id DESC LIMIT 30
            `).all(user.id).map((e) => ({
                id: e.id,
                kind: e.kind,
                kindLabel: WALLET_KIND_LABELS[e.kind] || e.kind,
                amount: Number(e.amount),
                balanceAfter: Number(e.balance_after),
                key: e.entry_key,
                createdAt: e.created_at,
            }));
            return {
                status: 200,
                data: {
                    walletBalance: Number(user.balance),
                    entries,
                    gatewayConfigured: Boolean(process.env.ZARINPAL_MERCHANT_ID),
                    sandbox: true,
                },
            };
        }

        if (cleanPath === '/api/wallet/topup' && method === 'POST') {
            const raw = normalizeDigits(body?.amount);
            const amount = Number(raw);
            if (!Number.isInteger(amount) || amount < 10000 || amount > 100000000) {
                return {
                    status: 400,
                    data: { error: 'مبلغ باید عدد صحیحی بین ۱۰٬۰۰۰ و ۱۰۰٬۰۰۰٬۰۰۰ تومان باشد.' },
                };
            }
            const now = new Date().toISOString();
            const refId = `SBX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
            db.exec('BEGIN IMMEDIATE');
            try {
                const newBalance = Number(user.balance) + amount;
                db.prepare('UPDATE users SET balance = ? WHERE id = ?').run(newBalance, user.id);
                const key = `topup:${refId}`;
                const entryRes = db.prepare(`
                    INSERT INTO wallet_entries (user_id, kind, amount, balance_after, entry_key, created_at)
                    VALUES (?, 'topup', ?, ?, ?, ?)
                `).run(user.id, amount, newBalance, key, now);
                db.exec('COMMIT');
                return {
                    status: 201,
                    data: {
                        mode: 'sandbox',
                        walletBalance: newBalance,
                        refId,
                        entry: {
                            id: Number(entryRes.lastInsertRowid),
                            kind: 'topup',
                            kindLabel: WALLET_KIND_LABELS.topup,
                            amount,
                            balanceAfter: newBalance,
                            key,
                            createdAt: now,
                        },
                        message: 'کیف پول در حالت آزمایشی با موفقیت شارژ شد.',
                    },
                };
            } catch (err) {
                db.exec('ROLLBACK');
                throw err;
            }
        }

        if (cleanPath === '/api/delegations') {
            const ownerNumber = normalizeDigits(user.student_number || '');
            if (method === 'GET') {
                const rows = db.prepare(`
                    SELECT d.*, u.student_number AS owner_number, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.username AS owner_username
                    FROM meal_delegations d
                    JOIN users u ON u.id = d.owner_id
                    WHERE d.owner_id = ? OR d.representative_id = ? OR (d.representative_number = ? AND ? != '')
                    ORDER BY d.id DESC
                `).all(user.id, user.id, ownerNumber, ownerNumber);
                return { status: 200, data: { requests: rows.map(serializeDelegation) } };
            }
            if (method === 'POST') {
                const day = String(body?.date || '').trim();
                const meal = String(body?.meal || '').trim();
                const repNumber = normalizeDigits(body?.representativeNumber || '');
                if (!ownerNumber) {
                    return { status: 400, data: { error: 'شماره دانشجویی در حساب کاربری شما ثبت نشده است.' } };
                }
                if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !['صبحانه', 'ناهار', 'شام'].includes(meal) || !/^[0-9]+$/.test(repNumber)) {
                    return { status: 400, data: { error: 'تاریخ، وعده و شمارهٔ دانشجویی معتبر را وارد کنید.' } };
                }
                if (repNumber === ownerNumber) {
                    return { status: 400, data: { error: 'شمارهٔ نماینده باید با شمارهٔ دانشجویی شما متفاوت باشد.' } };
                }
                const dup = db.prepare(`
                    SELECT id FROM meal_delegations
                    WHERE owner_id = ? AND day = ? AND meal = ? AND status IN ('pending', 'approved')
                `).get(user.id, day, meal);
                if (dup) return { status: 409, data: { error: 'برای این وعده یک درخواست فعال وجود دارد.' } };
                const repUser = db.prepare('SELECT id FROM users WHERE student_number = ?').get(repNumber);
                const res = db.prepare(`
                    INSERT INTO meal_delegations (owner_id, representative_id, representative_number, day, meal, status, created_at)
                    VALUES (?, ?, ?, ?, ?, 'pending', ?)
                `).run(user.id, repUser?.id ?? null, repNumber, day, meal, new Date().toISOString());
                const created = db.prepare(`
                    SELECT d.*, u.student_number AS owner_number, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.username AS owner_username
                    FROM meal_delegations d JOIN users u ON u.id = d.owner_id WHERE d.id = ?
                `).get(res.lastInsertRowid);
                return { status: 201, data: { request: serializeDelegation(created) } };
            }
        }

        const delegationMatch = cleanPath.match(/^\/api\/delegations\/(\d+)$/);
        if (delegationMatch && (method === 'PATCH' || method === 'POST')) {
            const delegationId = Number(delegationMatch[1]);
            const nextStatus = String(body?.status || '').trim();
            const ownerNumber = normalizeDigits(user.student_number || '');
            const item = db.prepare('SELECT * FROM meal_delegations WHERE id = ?').get(delegationId);
            if (!item) return { status: 404, data: { error: 'درخواست نمایندگی یافت نشد.' } };
            const ownerCanCancel =
                nextStatus === 'cancelled' &&
                item.owner_id === user.id &&
                ['pending', 'approved'].includes(item.status);
            const repCanRespond =
                ['approved', 'declined'].includes(nextStatus) &&
                (item.representative_id === user.id || (ownerNumber && item.representative_number === ownerNumber)) &&
                item.status === 'pending';
            if (!ownerCanCancel && !repCanRespond) {
                return { status: 403, data: { error: 'وضعیت درخواست تغییر کرده یا شما مجاز به این عملیات نیستید.' } };
            }
            const nextRepId = repCanRespond ? user.id : item.representative_id;
            db.prepare('UPDATE meal_delegations SET status = ?, representative_id = ? WHERE id = ?')
                .run(nextStatus, nextRepId, delegationId);
            const updated = db.prepare(`
                SELECT d.*, u.student_number AS owner_number, u.first_name AS owner_first_name, u.last_name AS owner_last_name, u.username AS owner_username
                FROM meal_delegations d JOIN users u ON u.id = d.owner_id WHERE d.id = ?
            `).get(delegationId);
            return { status: 200, data: { request: serializeDelegation(updated) } };
        }

        if (cleanPath.startsWith('/api/manager/')) {
            if (user.role !== 'manager') {
                return { status: 403, data: { error: 'شما مجوز دسترسی به این بخش را ندارید.' } };
            }
            if (cleanPath === '/api/manager/overview' && method === 'GET') {
                const totalUsers = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
                const totalStudents = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'student'").get().c;
                const activeStats = db.prepare(`
                    SELECT COUNT(*) AS c, COALESCE(SUM(price_paid), 0) AS rev
                    FROM reservations WHERE status != 'cancelled'
                `).get();
                const byMeal = db.prepare(`
                    SELECT meal_type, COUNT(*) AS count FROM reservations WHERE status != 'cancelled' GROUP BY meal_type
                `).all();
                const lowStockItems = db.prepare('SELECT COUNT(*) AS c FROM inventory_items WHERE quantity <= min_threshold').get().c;
                const pendingSupplyRequests = db.prepare("SELECT COUNT(*) AS c FROM supply_requests WHERE status = 'pending'").get().c;
                return {
                    status: 200,
                    data: {
                        stats: {
                            totalUsers,
                            totalStudents,
                            activeReservations: activeStats.c,
                            totalRevenue: Number(activeStats.rev),
                            lowStockItems,
                            pendingSupplyRequests,
                        },
                        reservationsByMeal: byMeal,
                    },
                };
            }
            if (cleanPath === '/api/manager/foods') {
                if (method === 'GET') {
                    const foods = db.prepare('SELECT * FROM food_items ORDER BY meal_type, id').all().map((f) => ({
                        id: f.id,
                        code: f.code,
                        name: f.name,
                        mealType: f.meal_type,
                        mealTitle: MEAL_LABELS[f.meal_type] || f.meal_type,
                        price: Number(f.default_price),
                        isActive: Boolean(f.is_active),
                    }));
                    return { status: 200, data: { foods } };
                }
                if (method === 'POST') {
                    const name = String(body?.name || '').trim();
                    const mealType = String(body?.mealType || '').trim();
                    const price = Number(normalizeDigits(body?.price));
                    if (!name || !MEAL_LABELS[mealType] || !Number.isInteger(price) || price < 0) {
                        return { status: 400, data: { error: 'نام غذا، وعده و قیمت معتبر الزامی است.' } };
                    }
                    const code = `food-${crypto.randomBytes(4).toString('hex')}`;
                    const res = db.prepare(
                        'INSERT INTO food_items (code, name, meal_type, default_price) VALUES (?, ?, ?, ?)'
                    ).run(code, name, mealType, price);
                    return {
                        status: 201,
                        data: {
                            food: {
                                id: Number(res.lastInsertRowid),
                                code,
                                name,
                                mealType,
                                mealTitle: MEAL_LABELS[mealType],
                                price,
                                isActive: true,
                            },
                        },
                    };
                }
            }
            if (cleanPath === '/api/manager/program') {
                ensureTwoWeekOptions();
                if (method === 'GET') {
                    const program = db.prepare(`
                        SELECT mo.id, mo.day, mo.meal_type, mo.title, mo.price, mo.stock, dh.name AS hall_name
                        FROM meal_options mo JOIN dining_halls dh ON dh.id = mo.hall_id
                        ORDER BY mo.day ASC, mo.meal_type ASC, mo.id ASC LIMIT 80
                    `).all().map((o) => ({
                        id: o.id,
                        day: o.day,
                        mealType: o.meal_type,
                        mealTitle: MEAL_LABELS[o.meal_type],
                        title: o.title,
                        hallName: o.hall_name,
                        price: Number(o.price),
                        stock: Number(o.stock),
                    }));
                    const diningHalls = db.prepare('SELECT code AS id, name FROM dining_halls WHERE is_active = 1').all();
                    return { status: 200, data: { program, diningHalls } };
                }
                if (method === 'POST') {
                    const day = String(body?.day || '').trim();
                    const mealType = String(body?.mealType || '').trim();
                    const title = String(body?.title || '').trim();
                    const hallCode = String(body?.hallId || 'central').trim();
                    const price = Number(normalizeDigits(body?.price));
                    const stock = Number(normalizeDigits(body?.stock));
                    const hall = db.prepare('SELECT * FROM dining_halls WHERE code = ?').get(hallCode);
                    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !MEAL_LABELS[mealType] || !title || !hall || !Number.isInteger(price) || price < 0 || !Number.isInteger(stock) || stock < 0) {
                        return { status: 400, data: { error: 'اطلاعات برنامه غذایی کامل نیست.' } };
                    }
                    const variant = `custom-${crypto.randomBytes(3).toString('hex')}`;
                    const res = db.prepare(`
                        INSERT INTO meal_options (day, meal_type, variant, title, hall_id, price, stock)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                    `).run(day, mealType, variant, title, hall.id, price, stock);
                    return {
                        status: 201,
                        data: {
                            option: {
                                id: Number(res.lastInsertRowid),
                                day,
                                mealType,
                                mealTitle: MEAL_LABELS[mealType],
                                title,
                                hallName: hall.name,
                                price,
                                stock,
                            },
                        },
                    };
                }
            }
            if (cleanPath === '/api/manager/orders' && method === 'GET') {
                const rows = db.prepare(`
                    SELECT r.*, mo.title AS food_name, dh.name AS hall_name, u.first_name, u.last_name, u.username, u.student_number
                    FROM reservations r
                    JOIN meal_options mo ON mo.id = r.option_id
                    JOIN dining_halls dh ON dh.id = r.hall_id
                    JOIN users u ON u.id = r.user_id
                    ORDER BY r.id DESC LIMIT 100
                `).all();
                return { status: 200, data: { orders: rows.map(serializeReservation) } };
            }
        }

        if (cleanPath.startsWith('/api/warehouse/')) {
            if (!['warehouse', 'manager'].includes(user.role)) {
                return { status: 403, data: { error: 'شما مجوز دسترسی به این بخش را ندارید.' } };
            }
            if (cleanPath === '/api/warehouse/overview' && method === 'GET') {
                const items = db.prepare('SELECT * FROM inventory_items ORDER BY id ASC').all().map(serializeInventory);
                const movements = db.prepare(`
                    SELECT m.*, i.name AS item_name, i.unit, u.first_name, u.last_name, u.username
                    FROM stock_movements m
                    JOIN inventory_items i ON i.id = m.item_id
                    JOIN users u ON u.id = m.created_by
                    ORDER BY m.id DESC LIMIT 30
                `).all().map((m) => ({
                    id: m.id,
                    itemId: m.item_id,
                    itemName: m.item_name,
                    unit: m.unit,
                    movementType: m.movement_type,
                    movementLabel: MOVEMENT_LABELS[m.movement_type] || m.movement_type,
                    quantity: Number(m.quantity),
                    note: m.note,
                    createdBy: `${m.first_name || ''} ${m.last_name || ''}`.trim() || m.username,
                    createdAt: m.created_at,
                }));
                const supplyRequests = db.prepare(`
                    SELECT s.*, i.name AS item_name, i.unit, u.first_name, u.last_name, u.username
                    FROM supply_requests s
                    JOIN inventory_items i ON i.id = s.item_id
                    JOIN users u ON u.id = s.requested_by
                    ORDER BY s.id DESC LIMIT 30
                `).all().map((s) => ({
                    id: s.id,
                    itemId: s.item_id,
                    itemName: s.item_name,
                    unit: s.unit,
                    quantity: Number(s.quantity),
                    note: s.note,
                    status: s.status,
                    statusLabel: SUPPLY_STATUS_LABELS[s.status] || s.status,
                    requestedBy: `${s.first_name || ''} ${s.last_name || ''}`.trim() || s.username,
                    createdAt: s.created_at,
                }));
                return {
                    status: 200,
                    data: {
                        summary: {
                            totalItems: items.length,
                            lowStockCount: items.filter((i) => i.lowStock).length,
                            recentMovements: movements.length,
                            pendingSupplyRequests: supplyRequests.filter((s) => s.status === 'pending').length,
                        },
                        items,
                        movements,
                        supplyRequests,
                    },
                };
            }
            if (cleanPath === '/api/warehouse/goods') {
                if (method === 'GET') {
                    return {
                        status: 200,
                        data: { items: db.prepare('SELECT * FROM inventory_items ORDER BY id ASC').all().map(serializeInventory) },
                    };
                }
                if (method === 'POST') {
                    const name = String(body?.name || '').trim();
                    const unit = String(body?.unit || 'کیلوگرم').trim() || 'کیلوگرم';
                    const quantity = Number(normalizeDigits(body?.quantity ?? 0));
                    const minThreshold = Number(normalizeDigits(body?.minThreshold ?? 10));
                    if (!name || !Number.isFinite(quantity) || quantity < 0 || !Number.isFinite(minThreshold) || minThreshold < 0) {
                        return { status: 400, data: { error: 'اطلاعات کالا نامعتبر است.' } };
                    }
                    if (db.prepare('SELECT id FROM inventory_items WHERE name = ?').get(name)) {
                        return { status: 409, data: { error: 'کالایی با این نام قبلاً ثبت شده است.' } };
                    }
                    const res = db.prepare(
                        'INSERT INTO inventory_items (name, unit, quantity, min_threshold, updated_at) VALUES (?, ?, ?, ?, ?)'
                    ).run(name, unit, quantity, minThreshold, new Date().toISOString());
                    const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(res.lastInsertRowid);
                    return { status: 201, data: { item: serializeInventory(item) } };
                }
            }
            if (cleanPath === '/api/warehouse/movements' && method === 'POST') {
                const itemId = Number(body?.itemId);
                const movementType = String(body?.movementType || '').trim();
                const quantity = Number(normalizeDigits(body?.quantity));
                const note = String(body?.note || '').trim();
                if (!['in', 'out'].includes(movementType) || !Number.isFinite(quantity) || quantity <= 0) {
                    return { status: 400, data: { error: 'مقدار و نوع تراکنش معتبر نیست.' } };
                }
                const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(itemId);
                if (!item) return { status: 404, data: { error: 'کالای انتخاب‌شده یافت نشد.' } };
                if (movementType === 'out' && Number(item.quantity) < quantity) {
                    return { status: 400, data: { error: 'موجودی انبار برای خروج کافی نیست.' } };
                }
                const nextQty = movementType === 'in' ? Number(item.quantity) + quantity : Number(item.quantity) - quantity;
                const now = new Date().toISOString();
                db.exec('BEGIN IMMEDIATE');
                try {
                    db.prepare('UPDATE inventory_items SET quantity = ?, updated_at = ? WHERE id = ?').run(nextQty, now, item.id);
                    const mRes = db.prepare(
                        'INSERT INTO stock_movements (item_id, movement_type, quantity, note, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)'
                    ).run(item.id, movementType, quantity, note, user.id, now);
                    db.exec('COMMIT');
                    const updatedItem = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(item.id);
                    return {
                        status: 201,
                        data: {
                            item: serializeInventory(updatedItem),
                            movement: {
                                id: Number(mRes.lastInsertRowid),
                                itemId: item.id,
                                itemName: item.name,
                                unit: item.unit,
                                movementType,
                                movementLabel: MOVEMENT_LABELS[movementType],
                                quantity,
                                note,
                                createdBy: `${user.first_name} ${user.last_name}`.trim() || user.username,
                                createdAt: now,
                            },
                        },
                    };
                } catch (err) {
                    db.exec('ROLLBACK');
                    throw err;
                }
            }
            if (cleanPath === '/api/warehouse/supply-requests') {
                if (method === 'GET') {
                    const rows = db.prepare(`
                        SELECT s.*, i.name AS item_name, i.unit, u.first_name, u.last_name, u.username
                        FROM supply_requests s
                        JOIN inventory_items i ON i.id = s.item_id
                        JOIN users u ON u.id = s.requested_by
                        ORDER BY s.id DESC LIMIT 50
                    `).all();
                    return {
                        status: 200,
                        data: {
                            supplyRequests: rows.map((s) => ({
                                id: s.id,
                                itemId: s.item_id,
                                itemName: s.item_name,
                                unit: s.unit,
                                quantity: Number(s.quantity),
                                note: s.note,
                                status: s.status,
                                statusLabel: SUPPLY_STATUS_LABELS[s.status] || s.status,
                                requestedBy: `${s.first_name || ''} ${s.last_name || ''}`.trim() || s.username,
                                createdAt: s.created_at,
                            })),
                        },
                    };
                }
                if (method === 'POST') {
                    const itemId = Number(body?.itemId);
                    const quantity = Number(normalizeDigits(body?.quantity));
                    const note = String(body?.note || '').trim();
                    if (!Number.isFinite(quantity) || quantity <= 0) {
                        return { status: 400, data: { error: 'مقدار درخواست باید بزرگ‌تر از صفر باشد.' } };
                    }
                    const item = db.prepare('SELECT * FROM inventory_items WHERE id = ?').get(itemId);
                    if (!item) return { status: 404, data: { error: 'کالای انتخاب‌شده یافت نشد.' } };
                    const now = new Date().toISOString();
                    const res = db.prepare(
                        "INSERT INTO supply_requests (item_id, quantity, note, status, requested_by, created_at) VALUES (?, ?, ?, 'pending', ?, ?)"
                    ).run(item.id, quantity, note, user.id, now);
                    return {
                        status: 201,
                        data: {
                            supplyRequest: {
                                id: Number(res.lastInsertRowid),
                                itemId: item.id,
                                itemName: item.name,
                                unit: item.unit,
                                quantity,
                                note,
                                status: 'pending',
                                statusLabel: SUPPLY_STATUS_LABELS.pending,
                                requestedBy: `${user.first_name} ${user.last_name}`.trim() || user.username,
                                createdAt: now,
                            },
                        },
                    };
                }
            }
        }

        return { status: 404, data: { error: 'مسیر API یافت نشد.' } };
    }

    return { handle, close: () => db.close() };
}

function readRawBody(req) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('end', () => resolve(Buffer.concat(chunks)));
        req.on('error', reject);
    });
}

function proxyToDjango(djangoBaseUrl, req, rawBody) {
    return new Promise((resolve, reject) => {
        const target = new URL(req.url, djangoBaseUrl);
        const proxyReq = http.request(
            {
                hostname: target.hostname,
                port: target.port || 8000,
                path: target.pathname + target.search,
                method: req.method,
                headers: {
                    ...req.headers,
                    host: target.host,
                },
                timeout: 1500,
            },
            (proxyRes) => {
                const chunks = [];
                proxyRes.on('data', (c) => chunks.push(c));
                proxyRes.on('end', () => {
                    resolve({
                        statusCode: proxyRes.statusCode || 500,
                        headers: proxyRes.headers,
                        body: Buffer.concat(chunks),
                    });
                });
            }
        );
        proxyReq.on('error', reject);
        proxyReq.on('timeout', () => {
            proxyReq.destroy(new Error('Django proxy timeout'));
        });
        if (rawBody.length > 0) proxyReq.write(rawBody);
        proxyReq.end();
    });
}

export function djangoApiFallbackPlugin() {
    let store = null;
    const djangoUrl = (process.env.DJANGO_API_URL || '').trim();

    return {
        name: 'django-api-proxy-with-sqlite-fallback',
        configureServer(server) {
            server.middlewares.use(async (req, res, next) => {
                if (!req.url || !req.url.startsWith('/api/')) {
                    return next();
                }

                const rawBody = ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
                    ? Buffer.alloc(0)
                    : await readRawBody(req);

                if (djangoUrl) {
                    try {
                        const proxied = await proxyToDjango(djangoUrl, req, rawBody);
                        res.statusCode = proxied.statusCode;
                        for (const [k, v] of Object.entries(proxied.headers)) {
                            if (v !== undefined && k.toLowerCase() !== 'transfer-encoding') {
                                res.setHeader(k, v);
                            }
                        }
                        res.end(proxied.body);
                        return;
                    } catch {
                        // Fall back to local SQLite store if Django server is unreachable
                    }
                }

                if (!store) store = createNutritionApiStore();
                let parsedBody = {};
                if (rawBody.length > 0) {
                    try {
                        parsedBody = JSON.parse(rawBody.toString('utf-8'));
                    } catch {
                        res.statusCode = 400;
                        res.setHeader('Content-Type', 'application/json; charset=utf-8');
                        res.end(JSON.stringify({ error: 'ساختار JSON نامعتبر است.' }));
                        return;
                    }
                }

                try {
                    const result = store.handle(req.method, req.url, parsedBody, req.headers);
                    res.statusCode = result.status;
                    res.setHeader('Content-Type', 'application/json; charset=utf-8');
                    res.end(JSON.stringify(result.data));
                } catch (err) {
                    console.error('[API fallback error]', err);
                    res.statusCode = 500;
                    res.setHeader('Content-Type', 'application/json; charset=utf-8');
                    res.end(JSON.stringify({ error: 'خطای داخلی سرور.' }));
                }
            });
        },
    };
}
