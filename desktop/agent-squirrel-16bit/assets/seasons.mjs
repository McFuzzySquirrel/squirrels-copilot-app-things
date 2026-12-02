export function validBirthday(value) {
    if (value === "") return true;
    if (typeof value !== "string" || !/^\d{2}-\d{2}$/.test(value)) return false;
    const month = Number(value.slice(0, 2));
    const day = Number(value.slice(3));
    const days = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return month >= 1 && month <= 12 && day >= 1 && day <= days[month - 1];
}

export function automaticTheme(date = new Date(), birthday = "") {
    const year = date.getFullYear();
    const month = date.getMonth() + 1;
    const day = date.getDate();
    const today = `${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
    if (birthday && today === birthday) return "birthday";
    if ((month === 12 && day === 31) || (month === 1 && day === 1)) return "newyear";
    if (month === 2 && day === 14) return "valentines";
    if (month === 6) return "pride";
    if (month === 10) return "halloween";
    if (month === 12 && day <= 26) return "christmas";

    // Gregorian Easter Sunday, calculated using calendar dates rather than local durations.
    const a = year % 19;
    const b = Math.floor(year / 100);
    const c = year % 100;
    const d = Math.floor(b / 4);
    const e = b % 4;
    const f = Math.floor((b + 8) / 25);
    const g = Math.floor((b - f + 1) / 3);
    const h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4);
    const k = c % 4;
    const l = (32 + 2 * e + 2 * i - h - k) % 7;
    const m = Math.floor((a + 11 * h + 22 * l) / 451);
    const easterMonth = Math.floor((h + l - 7 * m + 114) / 31);
    const easterDay = ((h + l - 7 * m + 114) % 31) + 1;
    const daysFromEaster = (Date.UTC(year, month - 1, day) - Date.UTC(year, easterMonth - 1, easterDay)) / 86400000;
    return daysFromEaster >= -7 && daysFromEaster <= 1 ? "easter" : "classic";
}
