// Osterlea's own words in each set: its services, its time zone's name, when staff reply, and the one-tap booking on the first message.
// Service names fit a WhatsApp list row (24 characters). A second AI read the non-English ones with the rest.
import type { BusinessWords } from "../../src/words/format.ts";
import type { SetName } from "../../src/words/phrases.ts";

const make = (s: [string, string, string, string, string, string, string, string, string, string], zone: string, replyHours: string, quickBook: string): BusinessWords => ({
  haircut: s[0], child_haircut: s[1], fringe_trim: s[2], blow_dry: s[3], full_color: s[4], conditioning: s[5], eyebrow_shape: s[6], manicure: s[7], pedicure: s[8], patch_test: s[9], zone, replyHours, quickBook, quickService: "haircut",
});

export const names: Record<SetName, BusinessWords> = {
  en: make(["Haircut", "Child's haircut", "Fringe trim", "Blow dry", "Full color", "Conditioning", "Eyebrow shape", "Manicure", "Pedicure", "Patch test"], "Chicago time", "between 10 am and 7 pm", "Book a haircut"),
  es: make(["Corte de pelo", "Corte infantil", "Arreglo de flequillo", "Secado", "Tinte completo", "Acondicionamiento", "Diseño de cejas", "Manicura", "Pedicura", "Prueba de alergia"], "hora de Chicago", "de 10 a. m. a 7 p. m.", "Reservar un corte"),
  ar: make(["قص شعر", "قص شعر أطفال", "قص الغرة", "تجفيف الشعر", "صبغة كاملة", "علاج مرطب", "تحديد الحواجب", "مانيكير", "باديكير", "اختبار الحساسية"], "بتوقيت شيكاغو", "بين 10 ص و7 م", "حجز قص شعر"),
  hi: make(["हेयरकट", "बच्चों का हेयरकट", "फ़्रिंज ट्रिम", "ब्लो ड्राई", "फ़ुल कलर", "कंडीशनिंग", "आइब्रो शेप", "मैनीक्योर", "पेडीक्योर", "पैच टेस्ट"], "शिकागो का समय", "सुबह 10 से शाम 7 बजे के बीच", "हेयरकट बुक करें"),
  ta: make(["முடி வெட்டு", "குழந்தை முடி வெட்டு", "முன்முடி வெட்டு", "ப்ளோ ட்ரை", "ஃபுல் கலர்", "கண்டிஷனிங்", "புருவ வடிவமைப்பு", "மெனிக்யூர்", "பெடிக்யூர்", "பேட்ச் டெஸ்ட்"], "சிகாகோ நேரம்", "காலை 10 முதல் மாலை 7 மணிக்குள்", "முடி வெட்ட முன்பதிவு"),
  "hi-latin": make(["Haircut", "Bachchon ka haircut", "Fringe trim", "Blow dry", "Full color", "Conditioning", "Eyebrow shape", "Manicure", "Pedicure", "Patch test"], "Chicago time", "subah 10 se shaam 7 baje ke beech", "Haircut book karein"),
  "ta-latin": make(["Haircut", "Kuzhandhai haircut", "Fringe trim", "Blow dry", "Full color", "Conditioning", "Eyebrow shape", "Manicure", "Pedicure", "Patch test"], "Chicago time", "kaalai 10 mudhal maalai 7 varai", "Haircut book panna"),
};
