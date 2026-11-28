/* إعدادات المؤسسة — يمكن تعديلها دون المساس ببقية الكود */
window.APP_CONFIG = {
  version: "2.3.0",
  school: {
    top: ["الجمهورية الجزائرية الديمقراطية الشعبية", "وزارة التربية الوطنية"],
    side: ["مديرية التربية لولاية الشلف", "ثانوية مالك بن نبي بوقادير", "السنة الدراسية 2026-2027"],
    footer: "ثانوية مالك بن نبي بوقادير — الشلف",
    signature: "المدير (ة) / المستشار (ة)"
  },
  /* المزامنة: تُرفع الأعداد الإجمالية فقط (بدون أسماء أو أرقام تلاميذ) */
  cloud: {
    url: "https://qr-attendance-malek-bennabi-default-rtdb.europe-west1.firebasedatabase.app",
    org: "malek_bennabi_2026"
  },
  /* مكتبة قراءة QR الاحتياطية (للمتصفحات التي لا تدعم BarcodeDetector).
     الأفضل وضع الملف محليًا في assets/vendor/jsQR.js ليعمل دون إنترنت. */
  qrLib: [
    "assets/vendor/jsQR.js",
    "https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js",
    "https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js"
  ]
};
