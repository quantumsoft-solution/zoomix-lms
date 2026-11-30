/**
 * Owner's demo guide (Arabic, RTL) → PDF. Reads demo credentials at runtime from ~/.zoomix-lms-secrets and the
 * screenshots from <screensDir>; prints with Chromium (correct Arabic shaping). Output contains passwords → keep private.
 *   tsx scripts/docs/demo-guide.ts <screensDir> <out.pdf>
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { chromium } from '@playwright/test';

const [screens, outPdf] = [process.argv[2], process.argv[3] ?? path.join(os.homedir(), 'Desktop', 'ZOOMIX-Demo-Guide.pdf')];
const SECRETS = path.join(os.homedir(), '.zoomix-lms-secrets');
const env = Object.fromEntries(fs.readFileSync(path.join(SECRETS, 'prod-demo.env'), 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1).replace(/^"|"$/g, '')]));
const totp: Record<string, string> = JSON.parse(fs.readFileSync(path.join(SECRETS, 'prod-totp.json'), 'utf8'));
const SITE = 'https://quantumsoft.solutions/zoomix-lms';
const CONSOLE = 'https://zoomix-lms-console.vercel.app/zoomix-lms/ar/platform';
const img = (n: string) => `data:image/png;base64,${fs.readFileSync(path.join(screens, `${n}.png`)).toString('base64')}`;
const LOGO = `data:image/png;base64,${fs.readFileSync(path.join(process.cwd(), 'src/assets/zoomix-logo.png')).toString('base64')}`;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

async function qr(label: string, account: string, key: string) {
  const uri = `otpauth://totp/${encodeURIComponent(`ZOOMIX:${account}`)}?secret=${totp[key]}&issuer=ZOOMIX&digits=6&period=30`;
  const svg = await QRCode.toString(uri, { type: 'svg', margin: 1, width: 150 });
  return `<div class="qr"><div>${svg}</div><b>${label}</b><code>${account}</code><small>المفتاح اليدوي: <code>${totp[key].replace(/(.{4})/g, '$1 ').trim()}</code></small></div>`;
}

const ACCOUNTS: [string, string, string, string][] = [
  ['مدير النظام (Admin)', 'admin@zoomix.academy', '✔ رمز تحقق', 'المستخدمين والصلاحيات، الإعدادات، ترحيل البيانات، سجل التدقيق، حذف/تصدير بيانات طالب'],
  ['المدير العام (Manager)', 'manager@zoomix.academy', '✔ رمز تحقق', 'لوحة الأرقام، اعتماد الخصومات والشهادات، التقارير، الإعلانات'],
  ['رئيس المدربين (Head)', 'head@zoomix.academy', '—', 'اعتماد المحتوى والدرجات والمشاريع، مؤشرات أداء المدربين، الاستبيانات، ترشيح الشهادات'],
  ['مدرب', 'karim@zoomix.academy', '—', 'محاضرات اليوم، تسجيل الحضور، المحتوى والتكليفات والاختبارات والدرجات لمجموعاته فقط'],
  ['مدرب (آخر)', 'sara@zoomix.academy', '—', 'نفس الصلاحيات لمجموعات مختلفة (لتجربة إن كل مدرب يشوف مجموعاته بس)'],
  ['استقبال — فرع مدينة نصر', 'reception.nc@zoomix.academy', '—', 'تسجيل طلاب جدد، تحصيل المدفوعات والإيصالات، الجدول والقاعات — بدون أي بيانات أكاديمية'],
  ['استقبال — فرع مصر الجديدة', 'reception.he@zoomix.academy', '—', 'نفس السابق لفرع مختلف (لتجربة عزل الفروع)'],
  ['طالبة (مريم)', 'mariam@student.zoomix.academy', '—', 'محاضرتها القادمة، الحضور، الكورسات، التكليفات والاختبارات، الدرجات، المستحقات، الشهادة'],
  ['طلاب آخرون', 'student2@student.zoomix.academy … student120@…', '—', 'حسابات طلاب إضافية (نفس كلمة المرور)'],
];

const TOUR: [string, string, string[]][] = [
  ['01-login', 'شاشة الدخول', ['الدخول بالبريد أو رقم الموبايل + كلمة المرور', 'زر «EN» يغيّر اللغة، والوضع الليلي من قائمة المستخدم', 'المدير ومدير النظام: بعد كلمة المرور يُطلب رمز من تطبيق Authenticator']],
  ['02-admin-home', 'مدير النظام — الرئيسية', ['حالة النظام والطلبات المعلّقة', 'القائمة الجانبية فيها كل الأقسام حسب الصلاحية']],
  ['03-admin-users', 'مدير النظام — المستخدمون', ['«إضافة مستخدم» لإضافة موظف/مدرب/طالب', '«استيراد من Excel» لإضافة عدد كبير مرة واحدة', 'افتح أي مستخدم لتغيير الدور أو الفرع أو إيقافه (يتطلب تأكيد الهوية)']],
  ['18-handover', 'مدير النظام — رابط التفعيل لمستخدم جديد', ['لأي حساب لم يسجّل دخول: «إنشاء رابط تفعيل» ← «إرسال عبر واتساب»', 'الرابط يُستخدم مرة واحدة وصالح 72 ساعة — صاحب الحساب يختار كلمة المرور بنفسه']],
  ['04-admin-migration', 'مدير النظام — ترحيل البيانات', ['نقل بياناتك القديمة: الطلاب ← المجموعات ← التسجيل والأرصدة', 'حمّل القالب، املأه، ارفعه: النظام يراجع كل صف ويعرض الأخطاء قبل أي استيراد']],
  ['05-admin-settings', 'مدير النظام — الإعدادات', ['اسم الأكاديمية والعملة والمنطقة الزمنية', 'قواعد الحضور والشهادات والأمان', 'تصدير كل بيانات الأكاديمية كملف ZIP']],
  ['06-manager-home', 'المدير العام — لوحة الأرقام', ['المحصّل والمتأخرات والإشغال والحضور', 'مقارنة الفروع والإيرادات آخر 12 شهر', 'الموافقات المعلّقة (خصومات وشهادات)']],
  ['07-manager-reports', 'التقارير', ['11 تقرير بفلاتر (فرع، برنامج، مجموعة، فترة)', 'طباعة PDF، وتصدير Excel (يتطلب تأكيد الهوية)']],
  ['08-head-home', 'رئيس المدربين — الرئيسية', ['عدد ما ينتظر اعتماده وأقدم طلب', 'المدربون تحت إشرافه ومؤشراتهم']],
  ['09-head-approvals', 'رئيس المدربين — الاعتمادات', ['لا يرى الطالب أي محتوى أو درجة قبل الاعتماد', 'الإرجاع للمدرب يتطلب ملاحظة']],
  ['10-instructor-home', 'المدرب — اليوم', ['محاضرات اليوم وزر «تسجيل الحضور»', 'رابط الاجتماع للمحاضرات الأونلاين']],
  ['11-instructor-groups', 'المدرب — مجموعاتي', ['افتح مجموعة: الطلاب، المحتوى، التكليفات، الاختبارات، الدرجات، المشروع النهائي']],
  ['12-reception-home', 'الاستقبال — الرئيسية', ['محاضرات اليوم في الفرع، المتأخرات، طلبات التسجيل الأونلاين']],
  ['13-reception-register', 'الاستقبال — تسجيل طالب جديد', ['بيانات الطالب مرة واحدة ← البرنامج والمستوى ← المجموعة ← خطة الدفع', 'موافقة الطالب (أو وليّ الأمر لأقل من 18) على الخصوصية مطلوبة']],
  ['14-reception-payments', 'الاستقبال — المدفوعات', ['«تسجيل دفعة» ← إيصال للطباعة برقم متسلسل', 'المتأخرات مع زر اتصال وواتساب']],
  ['15-student-home', 'الطالب — الرئيسية', ['المحاضرة القادمة، القسط القادم، نسبة الحضور، الإعلانات']],
  ['16-student-mobile', 'الطالب — على الموبايل', ['نفس النظام على الموبايل، مع شريط سفلي سريع']],
  ['17-platform-console', 'كونسول المنصة (لشركتكم فقط)', ['إدارة الأكاديميات والباقات وجلسات الدعم ونوافذ الصيانة', 'لا يرى بيانات الطلاب أو الدرجات أو المدفوعات']],
];

async function main() {
  const qrs = [await qr('مدير النظام', 'admin@zoomix.academy', 'zoomix:admin@zoomix.academy'), await qr('المدير العام', 'manager@zoomix.academy', 'zoomix:manager@zoomix.academy'), await qr('كونسول المنصة', 'platform@quantumsoft.dev', 'platform:platform@quantumsoft.dev')].join('');
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>ZOOMIX — دليل الديمو</title>
<style>
@page { size: A4; margin: 14mm 13mm; }
* { box-sizing: border-box; }
body { font-family: "Geeza Pro", "Noto Naskh Arabic", "Segoe UI", Tahoma, sans-serif; color: #14172B; font-size: 11.5pt; line-height: 1.75; margin: 0; }
h1 { font-size: 26pt; margin: 0 0 6px; color: #1A3471; } h2 { font-size: 16pt; color: #255FD3; margin: 22px 0 8px; border-bottom: 2px solid #EDC042; padding-bottom: 4px; }
h3 { font-size: 12.5pt; margin: 14px 0 4px; } p { margin: 4px 0; }
.cover { height: 260mm; display: flex; flex-direction: column; justify-content: center; gap: 14px; }
.brand { display: block; width: 300px; height: auto; border-radius: 14px; }
.cover-band { background: #255FD3; color: #fff; border-radius: 18px; padding: 26px 28px; display: flex; flex-direction: column; gap: 10px; border-bottom: 6px solid #EDC042; } .cover-band h1 { color: #fff; }
.lead { font-size: 13pt; color: #5E6278; }
.box { border: 1px solid #E7E8F0; border-radius: 12px; padding: 12px 14px; margin: 10px 0; background: #FAFAFD; }
.warn { border-color: #F5C2C3; background: #FDECEC; color: #8a1f24; }
.ok { border-color: #bfe6cf; background: #E7F7EE; }
table { width: 100%; border-collapse: collapse; font-size: 10pt; margin: 6px 0; } th, td { border: 1px solid #E7E8F0; padding: 6px 7px; text-align: start; vertical-align: top; } th { background: #EEF3FD; }
code, .ltr { direction: ltr; unicode-bidi: embed; font-family: Menlo, Consolas, monospace; font-size: 9.5pt; }
.pw { font-size: 15pt; font-weight: 800; letter-spacing: 1px; color: #1A3471; }
.qrs { display: flex; gap: 12px; flex-wrap: wrap; } .qr { flex: 1; min-width: 160px; border: 1px solid #E7E8F0; border-radius: 12px; padding: 10px; text-align: center; display: flex; flex-direction: column; gap: 4px; align-items: center; } .qr svg { width: 140px; height: 140px; } .qr small { font-size: 8pt; color: #5E6278; }
.shot { page-break-inside: avoid; margin: 14px 0 18px; } .shot img { width: 100%; border: 1px solid #E7E8F0; border-radius: 10px; } .shot.mobile img { width: 38%; display: block; margin: 0 auto; }
ol, ul { margin: 4px 0; padding-inline-start: 22px; } li { margin: 2px 0; }
.pb { page-break-before: always; }
.step { display: flex; gap: 10px; margin: 8px 0; } .num { flex: none; width: 26px; height: 26px; border-radius: 50%; background: #255FD3; color: #fff; display: grid; place-items: center; font-weight: 700; font-size: 10pt; }
.small { font-size: 9.5pt; color: #5E6278; }
</style></head><body>

<section class="cover">
  <div class="cover-band">
    <img class="brand" src="${LOGO}" alt="ZOOMIX">
    <h1>ZOOMIX Academy LMS<br>دليل الديمو والاستخدام</h1>
  </div>
  <p class="lead">كل اللي محتاجه عشان تجرّب النظام: الروابط، حسابات كل دور، إزاي تدخل، إزاي تضيف ناسك، وإيه المطلوب منك بالظبط.</p>
  <div class="box"><b>رابط النظام:</b> <span class="ltr">${SITE}</span></div>
  <div class="box warn"><b>سرّي:</b> الملف ده فيه كلمات مرور ومفاتيح تحقق لحسابات الديمو. ما تبعتوش لحد ولا ترفعه على أي مكان عام.</div>
  <p class="small">تاريخ الإصدار: ${new Date().toLocaleDateString('ar-EG', { dateStyle: 'long' })}</p>
</section>

<h2 class="pb">١. الروابط</h2>
<table>
<tr><th>إيه</th><th>الرابط</th><th>لمين</th></tr>
<tr><td>النظام (الدخول)</td><td class="ltr">${SITE}/ar/login</td><td>كل المستخدمين</td></tr>
<tr><td>تسجيل طالب جديد أونلاين (عام)</td><td class="ltr">${SITE}/ar/register</td><td>أي زائر — الطلب يوصل للاستقبال</td></tr>
<tr><td>التحقق من شهادة (عام)</td><td class="ltr">${SITE}/ar/verify</td><td>أي حد معاه كود الشهادة أو QR</td></tr>
<tr><td>حالة الخدمة</td><td class="ltr">${SITE}/ar/status</td><td>عام</td></tr>
<tr><td>إشعار الخصوصية</td><td class="ltr">${SITE}/ar/privacy</td><td>عام</td></tr>
<tr><td>كونسول المنصة</td><td class="ltr">${CONSOLE}</td><td>شركتكم فقط (إدارة الأكاديميات)</td></tr>
</table>

<h2>٢. كلمة المرور والحسابات</h2>
<div class="box ok">كل حسابات الديمو بنفس كلمة المرور: <span class="pw ltr">${esc(env.DEMO_PW)}</span></div>
<table>
<tr><th>الدور</th><th>البريد (اسم الدخول)</th><th>رمز تحقق؟</th><th>يقدر يعمل إيه</th></tr>
${ACCOUNTS.map(([r, e, t, d]) => `<tr><td>${r}</td><td class="ltr">${e}</td><td>${t}</td><td>${d}</td></tr>`).join('')}
<tr><td>كونسول المنصة</td><td class="ltr">platform@quantumsoft.dev</td><td>✔ رمز تحقق</td><td>من رابط الكونسول فقط</td></tr>
</table>
<p class="small">فيه كمان أكاديمية تجريبية تانية «أكاديمية النخبة» (demo2) لتجربة العزل بين الأكاديميات، وبتظهر في الكونسول.</p>

<h2>٣. رمز التحقق (للمدير العام ومدير النظام والكونسول)</h2>
<div class="step"><div class="num">1</div><div>نزّل على موبايلك <b>Google Authenticator</b> أو <b>Microsoft Authenticator</b>.</div></div>
<div class="step"><div class="num">2</div><div>من التطبيق: «+» ← «مسح رمز QR» وامسح الرموز اللي تحت (كل رمز = حساب).</div></div>
<div class="step"><div class="num">3</div><div>عند الدخول: اكتب البريد وكلمة المرور، وبعدها اكتب الرقم المكوّن من 6 أرقام اللي ظاهر في التطبيق للحساب ده.</div></div>
<div class="qrs">${qrs}</div>
<p class="small">الرقم بيتغيّر كل 30 ثانية، وكل رقم يُستخدم مرة واحدة بس. لو اترفض، استنى الرقم اللي بعده.</p>

<h2 class="pb">٤. جولة بالصور — كل دور بيشوف إيه</h2>
${TOUR.map(([f, title, bullets]) => `<div class="shot${f.includes('mobile') ? ' mobile' : ''}"><h3>${title}</h3><img src="${img(f)}"><ul>${bullets.map((b) => `<li>${b}</li>`).join('')}</ul></div>`).join('')}

<h2 class="pb">٥. إزاي تضيف ناسك وتبدأ تشتغل</h2>
<h3>أ) موظف أو مدرب واحد</h3>
<ol>
<li>ادخل بحساب <b>مدير النظام</b> ← «المستخدمون» ← «إضافة مستخدم».</li>
<li>اختار الدور (مدير/رئيس مدربين/مدرب/استقبال/طالب)، والاسم، والبريد أو الموبايل، والفرع.</li>
<li>افتح المستخدم الجديد ← كارت <b>«رابط التفعيل»</b> ← «إنشاء رابط تفعيل» ← <b>«إرسال عبر واتساب»</b> أو «نسخ».</li>
<li>الشخص يفتح الرابط، يختار كلمة المرور، ويدخل. (الرابط يُستخدم مرة واحدة وصالح 72 ساعة).</li>
</ol>
<div class="box">ليه رابط واتساب؟ لأن إرسال البريد الإلكتروني ورسائل SMS لسه مش متفعّل على النسخة الحالية (شوف «المطلوب منك»). أول ما يتفعّل، الدعوة هتوصل لوحدها بالبريد.</div>
<h3>ب) طالب جديد</h3>
<ol><li>ادخل بحساب <b>الاستقبال</b> ← «تسجيل جديد»، وكمّل الخطوات لحد الدفع والإيصال.</li><li>افتح ملف الطالب ← «رابط التفعيل» ← واتساب، عشان الطالب يقدر يدخل ويشوف جدوله ومستحقاته.</li></ol>
<h3>ج) عدد كبير مرة واحدة (Excel)</h3>
<ol><li>مدير النظام ← «المستخدمون» ← «استيراد من Excel» ← حمّل القالب واملأه (طلاب ومدربين).</li><li>ارفع الملف: النظام بيراجع كل الصفوف ويعرض الأخطاء، ومش بيضيف حاجة غير لما تضغط «تأكيد».</li><li>لبيانات قديمة كاملة: «ترحيل البيانات» (المجموعات ثم التسجيل والمدفوع لكل طالب).</li></ol>
<h3>د) تجهيز أكاديميتك</h3>
<ol><li>«الإعدادات»: اسم الأكاديمية والشعار ومواعيد الإجازات.</li><li>«الفروع والقاعات» ← «البرامج والمستويات» (الأسعار وعدد المحاضرات) ← «المجموعات» (النظام يولّد المحاضرات ويكشف التعارض).</li><li>بعد كده الاستقبال يبدأ التسجيل والتحصيل، والمدربين يسجّلوا الحضور.</li></ol>
<div class="box warn"><b>مهم:</b> الأكاديمية اللي على الرابط حاليًا مليانة <b>بيانات تجريبية</b> (120 طالب وهمي، مدفوعات، درجات…). جرّب براحتك. لما تقرر تبدأ بجد، قولّي «امسح بيانات الديمو» وأنا أفضّيها وأسيب حساب مدير النظام بس، وبعدين تدخل بياناتك الحقيقية.</div>

<h2 class="pb">٦. المطلوب منك (بالترتيب)</h2>
<p>النظام شغال وتقدر تجرّبه كامل دلوقتي. البنود دي محتاجة حسابات أو قرارات منك قبل ما تشغّله بجد مع طلاب حقيقيين:</p>
<table>
<tr><th>#</th><th>المطلوب</th><th>ليه</th><th>تعمل إيه بالظبط</th></tr>
<tr><td>1</td><td><b>جرّب الديمو بكل الأدوار</b></td><td>تتأكد إن الشغل مطابق لاحتياجك</td><td>استخدم الجدول في القسم ٢، وابعتلي أي ملاحظة (صورة شاشة + وصف)</td></tr>
<tr><td>2</td><td><b>بريد إلكتروني للإرسال (SMTP)</b></td><td>دعوات المستخدمين واسترجاع كلمة المرور والإشعارات</td><td>اعمل حساب على خدمة إرسال زي Resend أو Brevo أو Amazon SES، أو ابعتلي بيانات SMTP بتاعة دومين الشركة (السيرفر والبورت واليوزر والباسورد وبريد المرسِل). أنا أضيفهم بنفسي</td></tr>
<tr><td>3</td><td><b>مزوّد رسائل SMS</b></td><td>رمز التحقق برقم الموبايل</td><td>اختار مزوّد مصري أو عالمي وابعتلي بيانات الـ API</td></tr>
<tr><td>4</td><td><b>تخزين الملفات (S3)</b></td><td>الملفات حاليًا لحد 4 ميجا بس (فيديوهات المحتوى ومشاريع الطلاب محتاجة أكبر)</td><td>حساب Cloudflare R2 أو AWS S3 (bucket + مفاتيح)</td></tr>
<tr><td>5</td><td><b>نسخة احتياطية يومية في منطقة تانية</b></td><td>حماية إضافية للبيانات فوق نسخ Neon</td><td>نفس حساب التخزين (bucket تاني)، وأنا أجهّز مفتاح التشفير وأفعّل الجدولة</td></tr>
<tr><td>6</td><td><b>فحص الفيروسات + حفظ اللوجات</b></td><td>شرط أمني قبل الإطلاق</td><td>موافقة على خدمتين صغيرتين بتكلفة شهرية بسيطة، وأنا أجهّزهم</td></tr>
<tr><td>7</td><td><b>اختبار اختراق خارجي</b></td><td>شرط قبل الإطلاق للعامة</td><td>تختار شركة. وثيقة النطاق جاهزة عندي أبعتها لهم</td></tr>
<tr><td>8</td><td><b>نقل السيرفرات لفرانكفورت + باقة قاعدة بيانات مدفوعة</b></td><td>السيرفرات حاليًا في أمريكا، فكل ضغطة من مصر بتاخد وقت زيادة. وباقة قاعدة البيانات المجانية بتتحمّل حوالي 10 طلبات في الثانية بس</td><td>موافقتك على باقة Neon مدفوعة (تكلفتها حسب الاستخدام — أراجع السعر الحالي معاك قبل التفعيل). أنا أنقل كل حاجة لفرانكفورت من غير ما البيانات تضيع</td></tr>
<tr><td>9</td><td><b>إيميل git في Vercel</b></td><td>عشان النشر التلقائي من GitHub يرجع يشتغل</td><td>ادخل Vercel ← Account Settings ← Emails وضيف ziaddmagdy911@gmail.com، أو قولّي أغيّر إيميل الكوميتات</td></tr>
<tr><td>10</td><td><b>قرار البداية الفعلية</b></td><td>—</td><td>لما تكون جاهز: «امسح بيانات الديمو» + اسم أكاديميتك وشعارها وفروعها</td></tr>
</table>
<div class="box"><b>ملخّص من الآخر:</b> جرّب دلوقتي بالحسابات اللي فوق. ابعتلي بيانات البريد والتخزين (بند 2 و 4) لأنهم الأهم عشان تضيف ناس حقيقيين بسهولة. وقولّي «امسح بيانات الديمو» لما تحب تبدأ بجد.</div>
<h2 class="pb">ملحق: بيئة الاختبار (Staging) — للمطوّرين وشركة الاختبار</h2>
<p>نسخة طبق الأصل من النظام على قاعدة بيانات منفصلة، فيها أكاديميتين تجريبيتين (A و B). الغرض منها اختبار الاختراق واختبار الحِمل، من غير أي لمس لبيانات الديمو الأساسية.</p>
<table>
<tr><th>إيه</th><th>الرابط</th></tr>
<tr><td>أكاديمية A</td><td class="ltr">https://zoomix-lms-staging.vercel.app</td></tr>
<tr><td>أكاديمية B</td><td class="ltr">https://zoomix-lms-staging-b.vercel.app</td></tr>
<tr><td>كونسول staging</td><td class="ltr">https://zoomix-lms-staging-console.vercel.app/ar/platform</td></tr>
</table>
<p class="small">البيئة دي مقفولة ومحمية. الدخول ليها محتاج «سر تجاوز» (bypass secret)، وكلمة مرور تانية غير الديمو. الاتنين محفوظين عندي في ملف الأسرار على جهازك (<span class="ltr">~/.zoomix-lms-secrets/staging-db.env</span>)، وبسلّمهم لشركة الاختبار وقت الحاجة بس.</p>
</body></html>`;
  if (process.env.GUIDE_HTML) fs.writeFileSync(process.env.GUIDE_HTML, html, { mode: 0o600 });
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.pdf({ path: outPdf, format: 'A4', printBackground: true, displayHeaderFooter: true, headerTemplate: '<div></div>', footerTemplate: '<div style="font-size:8px;width:100%;text-align:center;color:#999">ZOOMIX — سرّي · <span class="pageNumber"></span> / <span class="totalPages"></span></div>', margin: { top: '14mm', bottom: '16mm', left: '13mm', right: '13mm' } });
  await browser.close();
  fs.chmodSync(outPdf, 0o600);
  console.log('PDF →', outPdf);
}
main();
