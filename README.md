# ניהול משכנתא ובית — גרסה 2

אפליקציית אינטרנט (PWA) שמותקנת על הטלפון ועובדת גם במחשב.
הנתונים נשמרים ב-Firebase תחת `users/{uid}/apps/v2/...`.

## מבנה
```
index.html          דף האפליקציה
css/app.css         עיצוב (בהיר/כהה, מובייל + מחשב)
js/app.js           מעטפת, ניווט, מסך כניסה
js/store.js         נתונים חיים מ-Firebase + המרה חד-פעמית מהגרסה הקודמת
js/mortgage.js      מנוע חישוב משכנתא (מסלולים, שפיצר/קרן שווה, הצמדה, פירעון מוקדם)
js/recurring.js     תנועות קבועות שנרשמות אוטומטית כל חודש
js/bankreport.js    קריאת דוח יתרות PDF מהבנק — במכשיר בלבד (pdf.js ב-js/vendor/pdfjs)
js/cats.js          אייקון וצבע לכל קטגוריה
js/gestures.js      החלקה על תנועה ומשיכה לרענון (בטלפון)
js/pages/*.js       המסכים: ראשי, כסף, משכנתא, נכס, הגדרות
js/vendor/firebase.js  ספריית Firebase ארוזה בתוך האפליקציה (לא נטענת מגוגל)
fonts/              הגופן Heebo, שמור מקומית
sw.js, manifest.json   התקנה כאפליקציה ועבודה בלי רשת
tests/              בדיקות למנוע החישוב (npm test)
```

## מצב הדגמה
הוספת `?demo` לכתובת פותחת את האפליקציה עם נתוני דוגמה שנשמרים רק בדפדפן — בלי להתחבר ובלי לגעת בנתונים האמיתיים.

## העלאה לאוויר
1. מעלים את כל התיקייה לאירוח סטטי (Netlify / GitHub Pages / Firebase Hosting).
2. אם הכתובת חדשה: ב-Firebase Console ← Authentication ← Settings ← **Authorized domains** מוסיפים את הדומיין החדש.

## כללי אבטחה מומלצים ל-Firestore
Firebase Console ← Firestore Database ← Rules:
```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```
כל משתמש רואה וכותב רק את הנתונים של עצמו.
