// The assistant's fixed wording (SPEC 4.10): seven sets, since Hindi and Tamil each have one in their own letters and one in English letters.
// The five own-letter sets start from the agreed screens (design/looks/phrases.js). A second AI read all of it on 2026-12-24 (scripts/check-words.ts, research/2026-12-24-wording-check.md); the maker read 38 of the Tamil ones; no native reader has seen the Spanish, Arabic or Hindi.
import type { Language, Letters, Say } from "../chat/types.ts";

export const SETS = ["en", "es", "ar", "hi", "ta", "hi-latin", "ta-latin"] as const;
export type SetName = (typeof SETS)[number];
export const setFor = (language: Language, letters: Letters): SetName => (letters === "latin" && (language === "hi" || language === "ta") ? `${language}-latin` : language);
/** Each language's name in itself, for the picker. */
export const LANGUAGE_NAMES: Record<Language, string> = { en: "English", es: "Español", ar: "العربية", hi: "हिन्दी", ta: "தமிழ்" };

export interface Phrases {
  hello: string; askBody: string; servicesBody: string; pickLanguage: string;
  ask: string; person: string; s1: string; s2: string; confirm: string; other: string; send: string; keep: string; more: string; yesCancel: string; move: string; cancel: string;
  seeTimes: string; seeServices: string; seeList: string; timesTitle: string; daysTitle: string; servicesTitle: string; appointmentsTitle: string;
  offer: string; taken: string; nearest: string; newTime: string; safe: string; late: string; nosend: string; card: string; cancelQ: string; old: string; neu: string;
  booked: string; moved: string; cancelled: string; smoved: string; scancelled: string; mine: string; reminder: string; reference: string; withWho: string; minutes: string; free: string; am: string; pm: string;
  saved: { patch_test: string };
  say: Record<Say, string>;
  /** WhatsApp only: the first message, and deleting one's data (SPEC 4.12). `what` names everything that goes. */
  leaving: { notice: string; privacy: string; question: string; what: string; canceled: string; erase: string; keep: string; done: string; doneOne: string; doneMany: string; again: string };
  /** What only the website's chat window says, beside the messages. */
  web: { placeholder: string; send: string; mine: string; calendar: string; bookColor: string; retry: string; failed: string; reading: string; pickTime: string; days: string; close: string; starter: string; open: string; cx: string; see: string; yourTime: string };
  rule: string;
}

const LANGUAGES_LINE = "I can speak English, Spanish, Arabic, Hindi and Tamil."; // said in English, whatever the set (SPEC 4.10)

const en: Phrases = {
  hello: "Hello, this is the booking assistant at {name}. What would you like to do?", askBody: "What would you like to know?", servicesBody: "What would you like to book?", pickLanguage: "Please choose a language.",
  ask: "Ask a question", person: "Talk to a person", s1: "Need a patch test?", s2: "Wedding hair?", confirm: "Confirm", other: "Choose another time", send: "Send request", keep: "Keep it", more: "More times", yesCancel: "Yes, cancel", move: "Move", cancel: "Cancel",
  seeTimes: "See times", seeServices: "See services", seeList: "Choose", timesTitle: "Free times", daysTitle: "Other days", servicesTitle: "Services", appointmentsTitle: "Your appointments",
  offer: "These times are free.", taken: "That time was just taken. These are the nearest free times.", nearest: "Nothing fits that exactly. These are the nearest free times.", newTime: "Pick a new time.",
  safe: "Nothing is saved until you press Confirm.", late: "This is less than 24 hours away, so our staff must agree to the change.", nosend: "Nothing is sent until you press Send request.", card: "Your appointment", cancelQ: "Cancel this appointment?", old: "Now", neu: "New",
  booked: "Booked.", moved: "Your appointment is moved.", cancelled: "Canceled. That time is free again.", smoved: "Our staff moved your appointment.", scancelled: "Our staff canceled your appointment.", mine: "Your appointments", reminder: "Reminder of your appointment", reference: "Reference", withWho: "with", minutes: "minutes", free: "Free", am: "am", pm: "pm",
  saved: { patch_test: "Yes, for a full color. It must be clear, and done at least 48 hours before." },
  say: {
    too_long: "That message is too long. Please keep it under 300 characters.", typed_limit: "You've used today's typed messages. The buttons still work.", daily_limit: "I can't reply to any more messages today. Please write again tomorrow.", paused: "Typed replies are back in {hours} hours. Buttons still work.",
    not_understood: "Sorry, I didn't understand that. Use the buttons, or say it another way.", offer_person: "Would you like a person to help?", languages: LANGUAGES_LINE, other: "I can help with appointments and questions about the salon.",
    cant_read: "I can't read photos or voice notes.", closed_day: "We're closed that day.", impossible_date: "That date doesn't exist.", past_date: "That date has passed.", too_far: "We can't book that far ahead yet.",
    no_times: "I couldn't find a free time.", not_found: "I couldn't find that appointment.", no_appointments: "You have no appointments yet.", kept: "Your appointment stays as it is.", expired: "That offer ran out. Please look at the times again.",
    started: "That appointment has started, so only our staff can change it.", sent: "Request sent. Your appointment stays as it is until our staff agree.", declined: "Our staff couldn't agree to that time. Your appointment stays as it was.",
    time_gone: "That time was just taken.", changed: "Your appointment changed in the meantime. This is how it stands now.", already_waiting: "A request for this appointment is already waiting for our staff.", limit: "That is a lot of changes. Our staff can help from here.",
    not_in_documents: "Our pages don't say. Our staff can answer that.", document_limit: "You've asked today's questions. Our staff can answer more.", wait: "I've asked our staff. They reply here {replyHours}. You can still book or ask while you wait.",
    back: "You are talking to the assistant again.", closed: "Our staff closed this chat. Write again any time.", not_translated: "This reply is not translated.",
    ask_proof: "To open that booking, please send the phone number or email on it.", no_match: "Those details don't match a booking I can open.", proved: "Found it.",
    data_kept: "Nothing was deleted.",
  },
  leaving: {
    notice: "An AI answers here, and our staff can read this chat.", privacy: "Privacy:", question: "Delete your data?",
    what: "This removes your name, number, messages, appointments and patch-test results. It can't be undone.", canceled: "This will be canceled:", erase: "Delete it all", keep: "Keep my data",
    done: "Your data is deleted.", doneOne: "Your data is deleted and your appointment is canceled.", doneMany: "Your data is deleted and your appointments are canceled.", again: "If you write again, a new chat starts.",
  },
  rule: "Move or cancel free until 24 hours before.",
  web: { placeholder: "Type a message", send: "Send", mine: "My appointments", calendar: "Add to calendar", bookColor: "Book a full color", retry: "Try again", failed: "No reply. Check your connection.", reading: "Reading your message", pickTime: "Pick a time.", days: "Pick a day", close: "Close chat", starter: "Haircut Friday after 3?", open: "Book or ask", cx: "Cancel appointment", see: "See you on {day}.", yourTime: "your time" },
};

const es: Phrases = {
  hello: "Hola, soy el asistente de reservas de {name}. ¿Qué necesita?", askBody: "¿Qué le gustaría saber?", servicesBody: "¿Qué quiere reservar?", pickLanguage: "Elija un idioma.",
  ask: "Hacer una pregunta", person: "Hablar con alguien", s1: "¿Prueba de alergia?", s2: "¿Peinados de boda?", confirm: "Confirmar", other: "Elegir otra hora", send: "Enviar solicitud", keep: "Mantener la cita", more: "Más horarios", yesCancel: "Sí, cancelar", move: "Cambiar", cancel: "Cancelar",
  seeTimes: "Ver horas", seeServices: "Ver servicios", seeList: "Elegir", timesTitle: "Horas libres", daysTitle: "Otros días", servicesTitle: "Servicios", appointmentsTitle: "Sus citas",
  offer: "Estas horas están disponibles.", taken: "Esa hora se acaba de ocupar. Estas son las horas libres más cercanas.", nearest: "Ninguna hora coincide exactamente. Estas son las horas libres más cercanas.", newTime: "Elija una hora nueva.",
  safe: "No se guarda nada hasta que pulse Confirmar.", late: "Faltan menos de 24 horas, así que el personal debe aceptar el cambio.", nosend: "No se envía nada hasta que pulse Enviar solicitud.", card: "Su cita", cancelQ: "¿Cancelar esta cita?", old: "Actual", neu: "Nueva",
  booked: "Reservado.", moved: "Su cita se ha cambiado.", cancelled: "Cancelada. Esa hora vuelve a estar libre.", smoved: "El personal ha cambiado su cita.", scancelled: "El personal ha cancelado su cita.", mine: "Sus citas", reminder: "Recordatorio de su cita", reference: "Referencia", withWho: "con", minutes: "minutos", free: "Gratis", am: "a. m.", pm: "p. m.",
  saved: { patch_test: "Sí, para un tinte completo. La prueba de alergia debe salir bien y hacerse al menos 48 horas antes." },
  say: {
    too_long: "El mensaje es demasiado largo. Use menos de 300 caracteres.", typed_limit: "Ya ha usado todos los mensajes escritos de hoy. Los botones siguen funcionando.", daily_limit: "Hoy ya no puedo responder más mensajes. Escriba de nuevo mañana, por favor.", paused: "Los mensajes escritos vuelven a funcionar en {hours} h. Los botones siguen funcionando.",
    not_understood: "Perdón, no le he entendido. Use los botones o dígalo de otra forma.", offer_person: "¿Quiere que le ayude una persona?", languages: LANGUAGES_LINE, other: "Puedo ayudar con citas y preguntas sobre el salón.",
    cant_read: "No puedo leer fotos ni notas de voz.", closed_day: "Ese día estamos cerrados.", impossible_date: "Esa fecha no existe.", past_date: "Esa fecha ya ha pasado.", too_far: "Todavía no se puede reservar con tanta antelación.",
    no_times: "No he encontrado ninguna hora libre.", not_found: "No he encontrado esa cita.", no_appointments: "Todavía no tiene citas.", kept: "Su cita sigue igual.", expired: "Esa propuesta ha caducado. Vuelva a mirar las horas.",
    started: "Esa cita ya ha empezado y solo el personal puede cambiarla.", sent: "Solicitud enviada. Su cita sigue igual hasta que el personal acepte el cambio.", declined: "El personal no ha podido aceptar esa hora. Su cita sigue igual.",
    time_gone: "Esa hora se acaba de ocupar.", changed: "Su cita ha cambiado mientras tanto. Así está ahora.", already_waiting: "Ya hay una solicitud de esta cita esperando al personal.", limit: "Son muchos cambios. El personal puede ayudarle desde aquí.",
    not_in_documents: "No aparece en nuestras páginas. El personal puede responderle.", document_limit: "Ya ha usado todas las preguntas de hoy. El personal puede responder más.", wait: "He avisado al personal. Responden aquí {replyHours}. Mientras tanto puede reservar o preguntar.",
    back: "Está hablando de nuevo con el asistente.", closed: "El personal ha cerrado este chat. Escriba de nuevo cuando quiera.", not_translated: "Esta respuesta no está traducida.",
    ask_proof: "Para abrir esa reserva, envíe el teléfono o el correo que figura en ella.", no_match: "Esos datos no coinciden con una reserva que pueda abrir.", proved: "Encontrada.",
    data_kept: "No se ha eliminado nada.",
  },
  leaving: {
    notice: "Aquí responde una IA y nuestro personal puede leer este chat.", privacy: "Privacidad:", question: "¿Eliminar sus datos?",
    what: "Se eliminarán su nombre, número, mensajes, citas y resultados de pruebas de alergia. No se puede deshacer.", canceled: "Esto se cancelará:", erase: "Eliminar todo", keep: "Conservar mis datos",
    done: "Sus datos se han eliminado.", doneOne: "Sus datos se han eliminado y su cita se ha cancelado.", doneMany: "Sus datos se han eliminado y sus citas se han cancelado.", again: "Si vuelve a escribir, empezará un chat nuevo.",
  },
  rule: "Cambie o cancele sin cargo hasta 24 horas antes.",
  web: { placeholder: "Escriba un mensaje", send: "Enviar", mine: "Mis citas", calendar: "Añadir al calendario", bookColor: "Reservar un tinte completo", retry: "Reintentar", failed: "Sin respuesta. Compruebe su conexión.", reading: "Leyendo su mensaje", pickTime: "Elija una hora.", days: "Elija un día", close: "Cerrar el chat", starter: "¿Corte de pelo el viernes después de las 3?", open: "Reservar o preguntar", cx: "Cancelar la cita", see: "Nos vemos el {day}.", yourTime: "su hora local" },
};

const ar: Phrases = {
  hello: "مرحباً، معك مساعد الحجز في {name}. كيف يمكننا المساعدة؟", askBody: "ما الذي تودّون معرفته؟", servicesBody: "ما الخدمة المطلوبة؟", pickLanguage: "يرجى اختيار اللغة.",
  ask: "طرح سؤال", person: "التحدث مع موظف", s1: "يلزم اختبار حساسية؟", s2: "تسريحات أعراس؟", confirm: "تأكيد", other: "اختيار وقت آخر", send: "إرسال الطلب", keep: "الإبقاء عليه", more: "مواعيد أخرى", yesCancel: "نعم، إلغاء", move: "تغيير", cancel: "إلغاء",
  seeTimes: "عرض الأوقات", seeServices: "عرض الخدمات", seeList: "اختيار", timesTitle: "الأوقات المتاحة", daysTitle: "أيام أخرى", servicesTitle: "الخدمات", appointmentsTitle: "مواعيدك",
  offer: "هذه الأوقات متاحة.", taken: "حُجز هذا الوقت للتو. هذه أقرب الأوقات المتاحة.", nearest: "لا يوجد وقت مطابق. هذه أقرب الأوقات المتاحة.", newTime: "يرجى اختيار وقت جديد.",
  safe: "لن يُحفظ شيء قبل الضغط على تأكيد.", late: "بقي على الموعد أقل من 24 ساعة، لذلك يجب أن يوافق الموظفون على التغيير.", nosend: "لن يُرسل شيء قبل الضغط على إرسال الطلب.", card: "الموعد", cancelQ: "هل تودّون إلغاء هذا الموعد؟", old: "الحالي", neu: "الجديد",
  booked: "تم الحجز.", moved: "تم تغيير الموعد.", cancelled: "تم الإلغاء. هذا الوقت متاح من جديد.", smoved: "غيّر الموظفون الموعد.", scancelled: "ألغى الموظفون الموعد.", mine: "مواعيدك", reminder: "تذكير بالموعد", reference: "رقم الحجز", withWho: "مع", minutes: "دقيقة", free: "مجاناً", am: "ص", pm: "م",
  saved: { patch_test: "نعم، للصبغة الكاملة. يجب أن تكون نتيجة اختبار الحساسية سليمة، وأن يُجرى الاختبار قبل الصبغة بـ 48 ساعة على الأقل." },
  say: {
    too_long: "الرسالة طويلة جداً. يرجى ألا تتجاوز 300 حرف.", typed_limit: "انتهى عدد الرسائل المكتوبة لهذا اليوم. الأزرار ما زالت تعمل.", daily_limit: "لا يمكنني الرد على مزيد من الرسائل اليوم. يرجى الكتابة مرة أخرى غداً.", paused: "عدد الساعات المتبقية لعودة الردود المكتوبة: {hours}. الأزرار ما زالت تعمل.",
    not_understood: "عذراً، لم تتضح الرسالة. يمكن استخدام الأزرار أو إعادة صياغة الرسالة.", offer_person: "هل تودّون مساعدة من موظف؟", languages: LANGUAGES_LINE, other: "يمكنني المساعدة في المواعيد والأسئلة عن الصالون.",
    cant_read: "لا يمكنني قراءة الصور أو الرسائل الصوتية.", closed_day: "الصالون مغلق في ذلك اليوم.", impossible_date: "هذا التاريخ غير موجود.", past_date: "هذا التاريخ قد مضى.", too_far: "لا يمكن الحجز لموعد بعيد إلى هذا الحد حالياً.",
    no_times: "لم أجد وقتاً متاحاً.", not_found: "لم أجد هذا الموعد.", no_appointments: "لا توجد مواعيد بعد.", kept: "يبقى الموعد كما هو.", expired: "انتهت صلاحية الأوقات المعروضة. يرجى عرض الأوقات من جديد.",
    started: "بدأ هذا الموعد، لذلك لا يمكن تغييره إلا من قِبل الموظفين.", sent: "تم إرسال الطلب. يبقى الموعد كما هو حتى يوافق الموظفون.", declined: "لم يتمكن الموظفون من الموافقة على هذا الوقت. يبقى الموعد كما كان.",
    time_gone: "حُجز هذا الوقت للتو.", changed: "تغيّر الموعد في هذه الأثناء. هذا وضعه الآن.", already_waiting: "يوجد طلب لهذا الموعد بانتظار الموظفين.", limit: "هذه تغييرات كثيرة. يمكن للموظفين المساعدة من الآن.",
    not_in_documents: "هذه المعلومة غير موجودة في صفحاتنا. يمكن لموظفينا الإجابة.", document_limit: "انتهى عدد أسئلة اليوم. يمكن للموظفين الإجابة عن المزيد.", wait: "تم إبلاغ الموظفين. يردّون هنا {replyHours}. يمكن الحجز أو السؤال أثناء الانتظار.",
    back: "عادت المحادثة إلى المساعد.", closed: "أغلق الموظفون هذه المحادثة. يمكن الكتابة مجدداً في أي وقت.", not_translated: "هذا الرد غير مترجم.",
    ask_proof: "لفتح هذا الحجز، يرجى إرسال رقم الهاتف أو البريد المسجل فيه.", no_match: "لا تتطابق هذه البيانات مع حجز يمكن فتحه.", proved: "تم العثور عليه.",
    data_kept: "لم يُحذف شيء.",
  },
  leaving: {
    notice: "يجيب هنا ذكاء اصطناعي، ويمكن لموظفينا قراءة هذه المحادثة.", privacy: "الخصوصية:", question: "هل تودّون حذف بياناتكم؟",
    what: "سيُحذف الاسم والرقم والرسائل والمواعيد ونتائج اختبارات الحساسية. لا يمكن التراجع عن ذلك.", canceled: "سيُلغى ما يلي:", erase: "حذف الكل", keep: "الإبقاء على بياناتي",
    done: "تم حذف بياناتكم.", doneOne: "تم حذف بياناتكم وإلغاء موعدكم.", doneMany: "تم حذف بياناتكم وإلغاء مواعيدكم.", again: "عند الكتابة مرة أخرى، تبدأ محادثة جديدة.",
  },
  rule: "يمكن التغيير أو الإلغاء مجاناً حتى قبل 24 ساعة من الموعد.",
  web: { placeholder: "كتابة رسالة", send: "إرسال", mine: "مواعيدي", calendar: "إضافة إلى التقويم", bookColor: "حجز صبغة كاملة", retry: "إعادة المحاولة", failed: "لا يوجد رد. يرجى التحقق من الاتصال.", reading: "جارٍ قراءة الرسالة", pickTime: "يرجى اختيار وقت.", days: "اختيار يوم", close: "إغلاق المحادثة", starter: "قص شعر يوم الجمعة بعد الساعة 3؟", open: "حجز أو استفسار", cx: "إلغاء الموعد", see: "نراكم يوم {day}.", yourTime: "بتوقيتك" },
};

const hi: Phrases = {
  hello: "नमस्ते, यह {name} का बुकिंग असिस्टेंट है। हम आपकी क्या मदद कर सकते हैं?", askBody: "आप क्या जानना चाहते हैं?", servicesBody: "आप क्या बुक करना चाहते हैं?", pickLanguage: "कृपया भाषा चुनें।",
  ask: "सवाल पूछें", person: "स्टाफ़ से बात करें", s1: "पैच टेस्ट चाहिए?", s2: "शादी का हेयरस्टाइल?", confirm: "कन्फर्म करें", other: "दूसरा समय चुनें", send: "अनुरोध भेजें", keep: "रहने दें", more: "और समय", yesCancel: "हाँ, रद्द करें", move: "बदलें", cancel: "रद्द करें",
  seeTimes: "समय देखें", seeServices: "सेवाएँ देखें", seeList: "चुनें", timesTitle: "खाली समय", daysTitle: "दूसरे दिन", servicesTitle: "सेवाएँ", appointmentsTitle: "आपके अपॉइंटमेंट",
  offer: "ये समय खाली हैं।", taken: "वह समय अभी-अभी बुक हो गया। ये सबसे नज़दीकी खाली समय हैं।", nearest: "ठीक वैसा समय नहीं है। ये सबसे नज़दीकी खाली समय हैं।", newTime: "नया समय चुनें।",
  safe: "जब तक आप “कन्फर्म करें” नहीं दबाते, कुछ सेव नहीं होगा।", late: "24 घंटे से कम समय बचा है, इसलिए बदलाव के लिए स्टाफ़ की मंज़ूरी चाहिए।", nosend: "जब तक आप “अनुरोध भेजें” नहीं दबाते, कुछ नहीं भेजा जाएगा।", card: "आपका अपॉइंटमेंट", cancelQ: "यह अपॉइंटमेंट रद्द करें?", old: "मौजूदा", neu: "नया",
  booked: "बुक हो गया।", moved: "आपका अपॉइंटमेंट बदल गया है।", cancelled: "रद्द हो गया। वह समय फिर से खाली है।", smoved: "हमारे स्टाफ़ ने आपका अपॉइंटमेंट बदल दिया है।", scancelled: "हमारे स्टाफ़ ने आपका अपॉइंटमेंट रद्द कर दिया है।", mine: "आपके अपॉइंटमेंट", reminder: "आपके अपॉइंटमेंट का रिमाइंडर", reference: "रेफ़रेंस", withWho: "स्टाइलिस्ट", minutes: "मिनट", free: "मुफ़्त", am: "am", pm: "pm",
  saved: { patch_test: "हाँ, फ़ुल कलर के लिए। टेस्ट कम से कम 48 घंटे पहले हो और उसमें कोई रिएक्शन न हो।" },
  say: {
    too_long: "संदेश बहुत लंबा है। कृपया 300 अक्षरों से कम रखें।", typed_limit: "आज के लिखे संदेशों की सीमा पूरी हो गई। बटन अब भी काम कर रहे हैं।", daily_limit: "आज और संदेशों का जवाब नहीं दिया जा सकता। कृपया कल फिर लिखें।", paused: "लिखे हुए संदेशों के जवाब {hours} घंटे में फिर शुरू होंगे। बटन अब भी काम कर रहे हैं।",
    not_understood: "माफ़ कीजिए, समझ नहीं आया। बटन इस्तेमाल करें या दूसरी तरह लिखें।", offer_person: "क्या आप स्टाफ़ से मदद चाहेंगे?", languages: LANGUAGES_LINE, other: "मैं अपॉइंटमेंट और सैलून से जुड़े सवालों में मदद कर सकता हूँ।",
    cant_read: "मैं फ़ोटो या वॉइस नोट नहीं समझ सकता।", closed_day: "उस दिन सैलून बंद है।", impossible_date: "ऐसी कोई तारीख़ नहीं है।", past_date: "वह तारीख़ निकल चुकी है।", too_far: "इतने आगे की बुकिंग अभी नहीं हो सकती।",
    no_times: "कोई खाली समय नहीं मिला।", not_found: "वह अपॉइंटमेंट नहीं मिला।", no_appointments: "अभी आपका कोई अपॉइंटमेंट नहीं है।", kept: "आपका अपॉइंटमेंट वैसा ही है।", expired: "वह प्रस्ताव ख़त्म हो गया। कृपया समय फिर से देखें।",
    started: "वह अपॉइंटमेंट शुरू हो चुका है, इसलिए अब स्टाफ़ ही बदल सकता है।", sent: "अनुरोध भेज दिया। स्टाफ़ की मंज़ूरी तक आपका अपॉइंटमेंट वैसा ही रहेगा।", declined: "स्टाफ़ उस समय के लिए मंज़ूरी नहीं दे पाया। आपका अपॉइंटमेंट पहले जैसा है।",
    time_gone: "वह समय अभी-अभी बुक हो गया।", changed: "इस बीच आपका अपॉइंटमेंट बदल गया है। अभी यह ऐसा है।", already_waiting: "इस अपॉइंटमेंट का एक अनुरोध पहले से स्टाफ़ के पास है।", limit: "बदलाव बहुत हो गए। अब स्टाफ़ मदद कर सकता है।",
    not_in_documents: "हमारे पेज पर यह नहीं लिखा है। हमारा स्टाफ़ बता सकता है।", document_limit: "आज के सवाल पूरे हो गए। बाकी का जवाब स्टाफ़ दे सकता है।", wait: "हमने स्टाफ़ को बता दिया है। वे {replyHours} यहीं जवाब देंगे। तब तक आप बुक कर सकते हैं या पूछ सकते हैं।",
    back: "अब आप फिर से असिस्टेंट से बात कर रहे हैं।", closed: "स्टाफ़ ने यह चैट बंद कर दी है। कभी भी फिर लिखें।", not_translated: "इस जवाब का अनुवाद नहीं हुआ है।",
    ask_proof: "वह बुकिंग खोलने के लिए उस पर दर्ज फ़ोन नंबर या ईमेल भेजें।", no_match: "यह जानकारी किसी ऐसी बुकिंग से नहीं मिलती जिसे मैं खोल सकूँ।", proved: "मिल गया।",
    data_kept: "कुछ भी नहीं हटाया गया।",
  },
  leaving: {
    notice: "यहाँ AI जवाब देता है, और हमारा स्टाफ़ भी यह चैट पढ़ सकता है।", privacy: "गोपनीयता:", question: "आपका डेटा हटाएँ?",
    what: "आपका नाम, नंबर, संदेश, अपॉइंटमेंट और पैच टेस्ट के नतीजे हटा दिए जाएँगे। इसे वापस नहीं लाया जा सकता।", canceled: "यह रद्द हो जाएगा:", erase: "सब हटाएँ", keep: "मेरा डेटा रहने दें",
    done: "आपका डेटा हटा दिया गया है।", doneOne: "आपका डेटा हटा दिया गया है और आपका अपॉइंटमेंट रद्द कर दिया गया है।", doneMany: "आपका डेटा हटा दिया गया है और आपके अपॉइंटमेंट रद्द कर दिए गए हैं।", again: "फिर से लिखने पर नई चैट शुरू होगी।",
  },
  rule: "24 घंटे पहले तक मुफ़्त में बदल या रद्द कर सकते हैं।",
  web: { placeholder: "संदेश लिखें", send: "भेजें", mine: "मेरे अपॉइंटमेंट", calendar: "कैलेंडर में जोड़ें", bookColor: "फ़ुल कलर बुक करें", retry: "फिर कोशिश करें", failed: "कोई जवाब नहीं मिला। अपना कनेक्शन जाँचें।", reading: "आपका संदेश पढ़ा जा रहा है", pickTime: "समय चुनें।", days: "दिन चुनें", close: "चैट बंद करें", starter: "शुक्रवार 3 बजे के बाद हेयरकट?", open: "बुक करें या पूछें", cx: "अपॉइंटमेंट रद्द करें", see: "{day} को मिलते हैं।", yourTime: "आपके समय के अनुसार" },
};

const ta: Phrases = {
  hello: "வணக்கம், இது {name} முன்பதிவு உதவியாளர். உங்களுக்கு எப்படி உதவலாம்?", askBody: "என்ன தெரிந்துகொள்ள விரும்புகிறீர்கள்?", servicesBody: "எதை முன்பதிவு செய்ய வேண்டும்?", pickLanguage: "ஒரு மொழியைத் தேர்வு செய்யவும்.",
  ask: "கேள்வி கேட்க", person: "ஒருவரிடம் பேச", s1: "பேட்ச் டெஸ்ட் தேவையா", s2: "திருமண ஹேர்ஸ்டைல்?", confirm: "உறுதி செய்", other: "வேறு நேரம்", send: "கோரிக்கை அனுப்பு", keep: "மாற்றம் வேண்டாம்", more: "கூடுதல் நேரங்கள்", yesCancel: "ஆம், ரத்து செய்", move: "மாற்று", cancel: "ரத்து செய்",
  seeTimes: "நேரங்களைக் காட்டு", seeServices: "சேவைகளைக் காட்டு", seeList: "தேர்வு செய்", timesTitle: "காலி நேரங்கள்", daysTitle: "மற்ற நாட்கள்", servicesTitle: "சேவைகள்", appointmentsTitle: "உங்கள் முன்பதிவுகள்",
  offer: "இந்த நேரங்கள் காலியாக உள்ளன.", taken: "அந்த நேரம் இப்போதுதான் நிரம்பியது. அருகிலுள்ள காலி நேரங்கள் இவை.", nearest: "அதே நேரம் இல்லை. அருகிலுள்ள காலி நேரங்கள் இவை.", newTime: "புதிய நேரத்தைத் தேர்வு செய்யவும்.",
  safe: "“உறுதி செய்” பொத்தானை அழுத்தும் வரை எதுவும் சேமிக்கப்படாது.", late: "முன்பதிவுக்கு 24 மணி நேரத்திற்கும் குறைவாக உள்ளதால், மாற்றத்திற்கு எங்கள் ஊழியர்கள் ஒப்புக்கொள்ள வேண்டும்.", nosend: "“கோரிக்கை அனுப்பு” பொத்தானை அழுத்தும் வரை எதுவும் அனுப்பப்படாது.", card: "உங்கள் முன்பதிவு", cancelQ: "இந்த முன்பதிவை ரத்து செய்யவா?", old: "இப்போது", neu: "புதியது",
  booked: "முன்பதிவு செய்யப்பட்டது.", moved: "உங்கள் முன்பதிவு மாற்றப்பட்டது.", cancelled: "ரத்து செய்யப்பட்டது. அந்த நேரம் மீண்டும் காலியாக உள்ளது.", smoved: "எங்கள் ஊழியர்கள் உங்கள் முன்பதிவை மாற்றினர்.", scancelled: "எங்கள் ஊழியர்கள் உங்கள் முன்பதிவை ரத்து செய்தனர்.", mine: "உங்கள் முன்பதிவுகள்", reminder: "உங்கள் முன்பதிவு நினைவூட்டல்", reference: "குறிப்பு எண்", withWho: "ஸ்டைலிஸ்ட்", minutes: "நிமிடம்", free: "இலவசம்", am: "am", pm: "pm",
  saved: { patch_test: "ஆம், ஃபுல் கலருக்குத் தேவை. குறைந்தது 48 மணி நேரத்திற்கு முன் செய்து, ஒவ்வாமை இல்லை என்று தெரிய வேண்டும்." },
  say: {
    too_long: "செய்தி மிக நீளமாக உள்ளது. 300 எழுத்துகளுக்குள் எழுதவும்.", typed_limit: "இன்றைய எழுதும் செய்திகள் முடிந்தன. பொத்தான்கள் வேலை செய்யும்.", daily_limit: "இன்று இதற்கு மேல் பதில் அளிக்க முடியாது. நாளை மீண்டும் எழுதுங்கள்.", paused: "எழுதும் செய்திகளுக்கான பதில்கள் {hours} மணி நேரத்தில் மீண்டும் தொடங்கும். பொத்தான்கள் வேலை செய்யும்.",
    not_understood: "மன்னிக்கவும், புரியவில்லை. பொத்தான்களைப் பயன்படுத்தவும் அல்லது வேறு விதமாக எழுதவும்.", offer_person: "ஒரு ஊழியரின் உதவி வேண்டுமா?", languages: LANGUAGES_LINE, other: "முன்பதிவுகளுக்கும் சலூன் பற்றிய கேள்விகளுக்கும் உதவ முடியும்.",
    cant_read: "படங்களையும் குரல் செய்திகளையும் என்னால் படிக்க முடியாது.", closed_day: "அன்று சலூன் மூடியிருக்கும்.", impossible_date: "அப்படி ஒரு தேதி இல்லை.", past_date: "அந்தத் தேதி கடந்துவிட்டது.", too_far: "அவ்வளவு முன்கூட்டியே இன்னும் முன்பதிவு செய்ய முடியாது.",
    no_times: "காலி நேரம் எதுவும் கிடைக்கவில்லை.", not_found: "அந்த முன்பதிவு கிடைக்கவில்லை.", no_appointments: "உங்களுக்கு இன்னும் முன்பதிவு இல்லை.", kept: "உங்கள் முன்பதிவு அப்படியே இருக்கும்.", expired: "அந்த வாய்ப்பு முடிந்துவிட்டது. நேரங்களை மீண்டும் பார்க்கவும்.",
    started: "அந்த முன்பதிவு தொடங்கிவிட்டது. இனி ஊழியர்கள் மட்டுமே மாற்ற முடியும்.", sent: "கோரிக்கை அனுப்பப்பட்டது. ஊழியர்கள் ஒப்புக்கொள்ளும் வரை உங்கள் முன்பதிவு அப்படியே இருக்கும்.", declined: "அந்த நேரத்திற்கு ஊழியர்களால் ஒப்புக்கொள்ள முடியவில்லை. உங்கள் முன்பதிவு அப்படியே உள்ளது.",
    time_gone: "அந்த நேரம் இப்போதுதான் நிரம்பியது.", changed: "இதற்கிடையில் உங்கள் முன்பதிவு மாறியுள்ளது. இப்போதைய நிலை இதுதான்.", already_waiting: "இந்த முன்பதிவுக்கான கோரிக்கை ஏற்கனவே ஊழியர்களிடம் உள்ளது.", limit: "பல மாற்றங்கள் ஆகிவிட்டன. இனி ஊழியர்கள் உதவுவார்கள்.",
    not_in_documents: "எங்கள் பக்கங்களில் அது இல்லை. எங்கள் ஊழியர்கள் பதில் சொல்வார்கள்.", document_limit: "இன்றைய கேள்விகள் முடிந்தன. மற்றவற்றுக்கு ஊழியர்கள் பதில் சொல்வார்கள்.", wait: "ஊழியர்களிடம் தெரிவித்துள்ளோம். அவர்கள் {replyHours} இங்கே பதிலளிப்பார்கள். அதுவரை முன்பதிவு செய்யலாம் அல்லது கேள்வி கேட்கலாம்.",
    back: "நீங்கள் மீண்டும் உதவியாளருடன் பேசுகிறீர்கள்.", closed: "ஊழியர்கள் இந்த உரையாடலை முடித்துவிட்டனர். எப்போது வேண்டுமானாலும் மீண்டும் எழுதலாம்.", not_translated: "இந்தப் பதில் மொழிபெயர்க்கப்படவில்லை.",
    ask_proof: "அந்த முன்பதிவைத் திறக்க, அதில் உள்ள தொலைபேசி எண் அல்லது மின்னஞ்சலை அனுப்பவும்.", no_match: "இந்த விவரங்கள் நான் திறக்கக்கூடிய எந்த முன்பதிவுடனும் பொருந்தவில்லை.", proved: "கிடைத்தது.",
    data_kept: "எதுவும் நீக்கப்படவில்லை.",
  },
  leaving: {
    notice: "இங்கு AI பதிலளிக்கிறது. எங்கள் ஊழியர்களும் இந்த உரையாடலைப் படிக்கலாம்.", privacy: "தனியுரிமை:", question: "உங்கள் தரவை நீக்கவா?",
    what: "உங்கள் பெயர், எண், செய்திகள், முன்பதிவுகள், பேட்ச் டெஸ்ட் முடிவுகள் அனைத்தும் நீக்கப்படும். அவற்றைத் திரும்பப் பெற முடியாது.", canceled: "இது ரத்து செய்யப்படும்:", erase: "அனைத்தையும் நீக்கு", keep: "நீக்க வேண்டாம்",
    done: "உங்கள் தரவு நீக்கப்பட்டது.", doneOne: "உங்கள் தரவு நீக்கப்பட்டது. உங்கள் முன்பதிவும் ரத்து செய்யப்பட்டது.", doneMany: "உங்கள் தரவு நீக்கப்பட்டது. உங்கள் முன்பதிவுகளும் ரத்து செய்யப்பட்டன.", again: "மீண்டும் எழுதினால், புதிய உரையாடல் தொடங்கும்.",
  },
  rule: "24 மணி நேரத்திற்கு முன்பு வரை இலவசமாக மாற்றலாம் அல்லது ரத்து செய்யலாம்.",
  web: { placeholder: "செய்தி எழுதவும்", send: "அனுப்பு", mine: "என் முன்பதிவுகள்", calendar: "காலெண்டரில் சேர்", bookColor: "ஃபுல் கலர் புக் செய்", retry: "மீண்டும் முயற்சி", failed: "பதில் வரவில்லை. உங்கள் இணைப்பைச் சரிபார்க்கவும்.", reading: "உங்கள் செய்தியைப் படிக்கிறோம்", pickTime: "நேரத்தைத் தேர்வு செய்யவும்.", days: "ஒரு நாளைத் தேர்வு செய்யவும்", close: "அரட்டையை மூடு", starter: "வெள்ளிக்கிழமை 3 மணிக்கு மேல் முடி வெட்ட முடியுமா?", open: "புக் செய்ய அல்லது கேட்க", cx: "முன்பதிவை ரத்து செய்", see: "{day} அன்று சந்திப்போம்.", yourTime: "உங்கள் நேரப்படி" },
};

const hiLatin: Phrases = {
  hello: "Namaste, yeh {name} ka booking assistant hai. Hum aapki kya madad karein?", askBody: "Aap kya jaanna chahte hain?", servicesBody: "Aap kya book karna chahte hain?", pickLanguage: "Apni bhasha chunein.",
  ask: "Sawaal poochein", person: "Staff se baat karein", s1: "Patch test chahiye?", s2: "Shaadi ka hairstyle?", confirm: "Confirm karein", other: "Doosra time chunein", send: "Request bhejein", keep: "Rehne dein", more: "Aur time", yesCancel: "Haan, cancel karein", move: "Badlein", cancel: "Cancel karein",
  seeTimes: "Time dekhein", seeServices: "Services dekhein", seeList: "Chunein", timesTitle: "Khaali time", daysTitle: "Doosre din", servicesTitle: "Services", appointmentsTitle: "Aapke appointment",
  offer: "Yeh time khaali hain.", taken: "Woh time abhi book ho gaya. Yeh sabse kareeb ke khaali time hain.", nearest: "Bilkul waisa time nahin hai. Yeh sabse kareeb ke khaali time hain.", newTime: "Naya time chunein.",
  safe: "Jab tak aap “Confirm karein” button nahin dabate, kuch save nahin hoga.", late: "24 ghante se kam bache hain, isliye badlaav ke liye staff ki manzoori chahiye.", nosend: "Jab tak aap “Request bhejein” button nahin dabate, kuch nahin bheja jayega.", card: "Aapka appointment", cancelQ: "Yeh appointment cancel karein?", old: "Abhi ka", neu: "Naya",
  booked: "Book ho gaya.", moved: "Aapka appointment badal gaya hai.", cancelled: "Cancel ho gaya. Woh time phir se khaali hai.", smoved: "Hamare staff ne aapka appointment badal diya hai.", scancelled: "Hamare staff ne aapka appointment cancel kar diya hai.", mine: "Aapke appointment", reminder: "Aapke appointment ka reminder", reference: "Reference", withWho: "stylist", minutes: "min", free: "Free", am: "am", pm: "pm",
  saved: { patch_test: "Haan, full color ke liye. Test kam se kam 48 ghante pehle ho aur koi reaction na ho." },
  say: {
    too_long: "Message bahut lamba hai. 300 akshar se kam rakhein.", typed_limit: "Aaj ke likhe hue message ki limit poori ho gayi. Button ab bhi kaam kar rahe hain.", daily_limit: "Aaj aur message ka jawab nahin diya ja sakta. Kripya kal phir likhein.", paused: "Likhe hue message ke jawab {hours} ghante mein phir shuru honge. Button ab bhi kaam kar rahe hain.",
    not_understood: "Maaf kijiye, samajh nahin aaya. Button use karein ya doosri tarah likhein.", offer_person: "Kya aap staff se madad chahenge?", languages: LANGUAGES_LINE, other: "Main appointment aur salon ke sawaalon mein madad kar sakta hoon.",
    cant_read: "Main photo ya voice note nahin samajh sakta.", closed_day: "Us din salon band hai.", impossible_date: "Aisi koi tareekh nahin hai.", past_date: "Woh tareekh nikal chuki hai.", too_far: "Itne aage ki booking abhi nahin ho sakti.",
    no_times: "Koi khaali time nahin mila.", not_found: "Woh appointment nahin mila.", no_appointments: "Abhi aapka koi appointment nahin hai.", kept: "Aapka appointment waisa hi hai.", expired: "Woh offer khatam ho gaya. Time phir se dekhein.",
    started: "Woh appointment shuru ho chuka hai, ab sirf staff badal sakta hai.", sent: "Request bhej di. Staff ki manzoori tak aapka appointment waisa hi rahega.", declined: "Staff us time ke liye manzoori nahin de paya. Aapka appointment pehle jaisa hai.",
    time_gone: "Woh time abhi book ho gaya.", changed: "Is beech aapka appointment badal gaya hai. Abhi yeh aisa hai.", already_waiting: "Is appointment ki ek request pehle se staff ke paas hai.", limit: "Bahut badlaav ho gaye. Ab staff madad karega.",
    not_in_documents: "Hamare page par yeh nahin likha hai. Staff bata sakta hai.", document_limit: "Aaj ke sawaal poore ho gaye. Baaki ka jawab staff de sakta hai.", wait: "Humne staff ko bata diya hai. Woh {replyHours} yahin jawab denge. Tab tak aap book kar sakte hain ya pooch sakte hain.",
    back: "Ab aap phir se assistant se baat kar rahe hain.", closed: "Staff ne yeh chat band kar di hai. Kabhi bhi phir likhein.", not_translated: "Is jawab ka anuvaad nahin hua hai.",
    ask_proof: "Woh booking kholne ke liye us par likha phone number ya email bhejein.", no_match: "Yeh jaankari aisi kisi booking se nahin milti jise main khol sakoon.", proved: "Mil gaya.",
    data_kept: "Kuch bhi delete nahin hua.",
  },
  leaving: {
    notice: "Yahan AI jawab deta hai, aur hamara staff bhi yeh chat padh sakta hai.", privacy: "Privacy:", question: "Aapka data delete karein?",
    what: "Aapka naam, number, messages, appointments aur patch test ke results delete ho jaayenge. Ise wapas nahin laaya ja sakta.", canceled: "Yeh cancel ho jaayega:", erase: "Sab delete karein", keep: "Mera data rehne dein",
    done: "Aapka data delete ho gaya hai.", doneOne: "Aapka data delete ho gaya hai aur aapka appointment cancel ho gaya hai.", doneMany: "Aapka data delete ho gaya hai aur aapke appointments cancel ho gaye hain.", again: "Phir se likhne par nayi chat shuru hogi.",
  },
  rule: "Appointment se 24 ghante pehle tak free mein badal sakte hain ya cancel kar sakte hain.",
  web: { placeholder: "Message likhein", send: "Bhejein", mine: "Mere appointment", calendar: "Calendar mein jodein", bookColor: "Full color book karein", retry: "Phir koshish karein", failed: "Koi jawab nahin aaya. Apna connection dekhein.", reading: "Aapka message padha ja raha hai", pickTime: "Time chunein.", days: "Din chunein", close: "Chat band karein", starter: "Friday 3 baje ke baad haircut?", open: "Book karein ya poochein", cx: "Appointment cancel karein", see: "{day} ko milte hain.", yourTime: "aapke time ke hisaab se" },
};

const taLatin: Phrases = {
  hello: "Vanakkam, idhu {name} booking assistant. Ungalukku eppadi udhavalaam?", askBody: "Enna therinjukka virumbureenga?", servicesBody: "Enna book pannanum?", pickLanguage: "Oru mozhiya therndhedunga.",
  ask: "Kelvi kekka", person: "Staff kitta pesa", s1: "Patch test venuma?", s2: "Kalyana hairstyle?", confirm: "Confirm pannunga", other: "Vera time", send: "Request anuppunga", keep: "Appadiye vidunga", more: "Innum times", yesCancel: "Aam, cancel pannunga", move: "Maathunga", cancel: "Cancel pannunga",
  seeTimes: "Time paarunga", seeServices: "Services paarunga", seeList: "Therndhedunga", timesTitle: "Free times", daysTitle: "Vera naal", servicesTitle: "Services", appointmentsTitle: "Unga appointments",
  offer: "Indha times free-ah irukku.", taken: "Andha time ippo dhaan book aayiduchu. Pakkathula irukkura free times idhu.", nearest: "Adhe time illa. Pakkathula irukkura free times idhu.", newTime: "Pudhu time therndhedunga.",
  safe: "“Confirm pannunga” button-a azhuthura varaikkum edhuvum save aagaadhu.", late: "Appointment-ku 24 mani nerathukkum kammiya irukku, adhanaala enga staff othukkanum.", nosend: "“Request anuppunga” button-a azhuthura varaikkum edhuvum pogaadhu.", card: "Unga appointment", cancelQ: "Indha appointment cancel pannava?", old: "Ippo", neu: "Pudhusu",
  booked: "Book aayiduchu.", moved: "Unga appointment maathiyaachu.", cancelled: "Cancel aayiduchu. Andha time thirumba free.", smoved: "Enga staff unga appointment maathinaanga.", scancelled: "Enga staff unga appointment cancel pannaanga.", mine: "Unga appointments", reminder: "Unga appointment reminder", reference: "Reference", withWho: "stylist", minutes: "min", free: "Free", am: "am", pm: "pm",
  saved: { patch_test: "Aam, full color-ku venum. Kurainjadhu 48 mani neram munnaadi pannanum, reaction irukka koodaadhu." },
  say: {
    too_long: "Message romba perusa irukku. 300 ezhuthukkulla ezhudhunga.", typed_limit: "Innaikku type panra messages mudinjidhu. Buttons velai seyyum.", daily_limit: "Innaikku idhukku mela badhil solla mudiyaadhu. Naalaikku thirumba ezhudhunga.", paused: "Type panra messages-ku badhil {hours} mani nerathula thirumba varum. Buttons velai seyyum.",
    not_understood: "Mannikkanum, puriyala. Buttons use pannunga illa vera maadhiri ezhudhunga.", offer_person: "Staff udhavi venuma?", languages: LANGUAGES_LINE, other: "Appointments, salon pathi kelvigalukku udhava mudiyum.",
    cant_read: "Photo, voice note ennaala paakkavo kekkavo mudiyaadhu.", closed_day: "Andha naal salon moodi irukkum.", impossible_date: "Appadi oru date illa.", past_date: "Andha date poyiduchu.", too_far: "Avvalavu naal munnaadiye innum book panna mudiyaadhu.",
    no_times: "Free time edhuvum kidaikkala.", not_found: "Andha appointment kidaikkala.", no_appointments: "Ungalukku innum appointment illa.", kept: "Unga appointment appadiye irukku.", expired: "Andha offer mudinjidhu. Times thirumba paarunga.",
    started: "Andha appointment aarambichiduchu, ini staff mattum dhaan maatha mudiyum.", sent: "Request anuppiyaachu. Staff othukkura varaikkum unga appointment appadiye irukkum.", declined: "Staff andha time-ku othukka mudiyala. Unga appointment appadiye irukku.",
    time_gone: "Andha time ippo dhaan book aayiduchu.", changed: "Idhukkulla unga appointment maariyirukku. Ippo ippadi irukku.", already_waiting: "Indha appointment-ku oru request already staff kitta irukku.", limit: "Niraiya maatrangal aayiduchu. Ini staff udhavuvaanga.",
    not_in_documents: "Enga pages-la adhu illa. Staff solluvaanga.", document_limit: "Innaikku kelvigal mudinjidhu. Matha kelvigalukku staff solluvaanga.", wait: "Staff kitta sollirukkom. Avanga {replyHours} inga badhil solluvaanga. Adhuvaraikkum book pannalaam illa kekkalaam.",
    back: "Neenga thirumba assistant kitta pesureenga.", closed: "Staff indha chat moodittaanga. Eppo venaalum thirumba ezhudhunga.", not_translated: "Indha badhil translate aagala.",
    ask_proof: "Andha booking thirakka, adhula irukkura phone number illa email anuppunga.", no_match: "Indha vivaram naan thirakka koodiya endha booking-oda-yum porundhala.", proved: "Kidaichiduchu.",
    data_kept: "Edhuvum delete aagala.",
  },
  leaving: {
    notice: "Inga AI badhil solludhu. Enga staff-um indha chat-a padikkalaam.", privacy: "Privacy:", question: "Unga data delete pannava?",
    what: "Unga peru, number, messages, appointments, patch test results ellaam delete aayidum. Thirumba kidaikkaadhu.", canceled: "Idhu cancel aagum:", erase: "Ellaam delete", keep: "Delete venaam",
    done: "Unga data delete aayiduchu.", doneOne: "Unga data delete aayiduchu. Unga appointment-um cancel aayiduchu.", doneMany: "Unga data delete aayiduchu. Unga appointments-um cancel aayiduchu.", again: "Thirumba ezhudhina, pudhu chat aarambikkum.",
  },
  rule: "24 mani nerathukku munnaadi varaikkum free-aa maathalaam illa cancel pannalaam.",
  web: { placeholder: "Message type pannunga", send: "Anuppunga", mine: "En appointments", calendar: "Calendar-la serkka", bookColor: "Full color book panna", retry: "Thirumba try pannunga", failed: "Badhil varala. Connection-a check pannunga.", reading: "Unga message padikkiren", pickTime: "Time therndhedunga.", days: "Oru naal therndhedunga", close: "Chat-a moodunga", starter: "Friday 3 manikku mela haircut mudiyuma?", open: "Book pannunga illa kelunga", cx: "Appointment cancel pannunga", see: "{day} anniki paapom.", yourTime: "unga time padi" },
};

const ALL: Record<SetName, Phrases> = { en, es, ar, hi, ta, "hi-latin": hiLatin, "ta-latin": taLatin };
export const phrasesFor = (set: SetName): Phrases => ALL[set];
