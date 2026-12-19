// How the voices should say what the subtitles show. Subtitles keep the screen's English;
// the Bangla voice gets each English word in Bengali script, so it says it the English way,
// and acronyms letter by letter (BOQ is "বি ও কিউ", not "bok").
const LETTER = { A: 'এ', B: 'বি', C: 'সি', D: 'ডি', E: 'ই', F: 'এফ', G: 'জি', H: 'এইচ', I: 'আই', J: 'জে', K: 'কে', L: 'এল', M: 'এম', N: 'এন', O: 'ও', P: 'পি', Q: 'কিউ', R: 'আর', S: 'এস', T: 'টি', U: 'ইউ', V: 'ভি', W: 'ডাবলিউ', X: 'এক্স', Y: 'ওয়াই', Z: 'জেড' };
const WORD = Object.fromEntries(`accept অ্যাকসেপ্ট|accounting অ্যাকাউন্টিং|accounts অ্যাকাউন্টস|advance অ্যাডভান্স|advances অ্যাডভান্সেস|after আফটার|all অল|amount অ্যামাউন্ট|analyses অ্যানালাইসিস|and অ্যান্ড|approval অ্যাপ্রুভাল|approvals অ্যাপ্রুভালস|attendance অ্যাটেনডেন্স|audit অডিট|balance ব্যালান্স|bank ব্যাংক|bill বিল|bills বিলস|board বোর্ড|bonus বোনাস|budget বাজেট|budgets বাজেটস|by বাই|cancel ক্যানসেল|categories ক্যাটাগরিজ|chains চেইনস|chart চার্ট|check চেক|cheque চেক|claim ক্লেইম|claims ক্লেইমস|client ক্লায়েন্ট|clients ক্লায়েন্টস|collections কালেকশনস|company কোম্পানি|comparative কম্পারেটিভ|conveyance কনভেয়েন্স|costings কস্টিংস|counts কাউন্টস|credit ক্রেডিট|current কারেন্ট|dashboard ড্যাশবোর্ড|date ডেট|day ডে|default ডিফল্ট|departments ডিপার্টমেন্টস|depreciate ডেপ্রিশিয়েট|design ডিজাইন|designations ডেজিগনেশনস|designers ডিজাইনারস|digital ডিজিটাল|director ডিরেক্টর|disburse ডিসবার্স|do ডু|done ডান|download ডাউনলোড|duty ডিউটি|employee এমপ্লয়ি|employees এমপ্লয়িজ|engineering ইঞ্জিনিয়ারিং|escape এসকেপ|every এভরি|excel এক্সেল|expense এক্সপেন্স|export এক্সপোর্ট|field ফিল্ড|filter ফিল্টার|fixed ফিক্সড|follow ফলো|for ফর|fund ফান্ড|gate গেট|goods গুডস|google গুগল|history হিস্টরি|hive হাইভ|holidays হলিডেজ|import ইমপোর্ট|in ইন|increments ইনক্রিমেন্টস|internal ইন্টারনাল|inventory ইনভেন্টরি|invoice ইনভয়েস|issue ইস্যু|issues ইস্যুজ|items আইটেমস|keys কিজ|lead লিড|leads লিডস|leave লিভ|letters লেটারস|level লেভেল|list লিস্ট|live লাইভ|loans লোনস|location লোকেশন|locations লোকেশনস|log লগ|lost লস্ট|low লো|management ম্যানেজমেন্ট|maps ম্যাপস|marketing মার্কেটিং|material ম্যাটেরিয়াল|meeting মিটিং|month মান্থ|movement মুভমেন্ট|my মাই|new নিউ|of অব|office অফিস|on অন|opening ওপেনিং|orders অর্ডারস|other আদার|out আউট|overhead ওভারহেড|package প্যাকেজ|packages প্যাকেজেস|page পেজ|passes পাসেস|payables পেয়েবলস|payments পেমেন্টস|payroll পেরোল|payslips পে-স্লিপস|permissions পারমিশনস|pipeline পাইপলাইন|postings পোস্টিংস|price প্রাইস|print প্রিন্ট|procurement প্রকিউরমেন্ট|profitability প্রফিটেবিলিটি|progress প্রোগ্রেস|project প্রজেক্ট|projects প্রজেক্টস|purchase পারচেজ|raise রেইজ|rate রেট|receivables রিসিভেবলস|received রিসিভড|reconciliation রিকনসিলিয়েশন|register রেজিস্টার|reports রিপোর্টস|requests রিকোয়েস্টস|requisitions রিকুইজিশনস|returns রিটার্নস|revaluations রিভ্যালুয়েশনস|reverse রিভার্স|revise রিভাইজ|roles রোলস|route রুট|routes রুটস|runs রানস|salaries স্যালারিজ|sales সেলস|same সেইম|save সেভ|self সেলফ|send সেন্ড|separations সেপারেশনস|settings সেটিংস|sheets শিটস|sign সাইন|sites সাইটস|staff স্টাফ|stage স্টেজ|stock স্টক|store স্টোর|stores স্টোরস|summary সামারি|supplier সাপ্লায়ার|suppliers সাপ্লায়ারস|sync সিঙ্ক|task টাস্ক|tasks টাস্কস|team টিম|the দ্য|this দিস|timeline টাইমলাইন|timelines টাইমলাইনস|to টু|top টপ|track ট্র্যাক|trade ট্রেড|transfers ট্রান্সফারস|types টাইপস|ups আপস|units ইউনিটস|up আপ|use ইউজ|users ইউজারস|vat ভ্যাট|voucher ভাউচার|vouchers ভাউচারস|way ওয়ে|with উইথ|won ওন|statements স্টেটমেন্টস|sets সেটস|finish ফিনিশ|assets অ্যাসেটস`.split('|').map(p => p.split(' ')));

const spell = s => s.split('').map(c => LETTER[c]).join(' ');
const missing = new Set();

function bnWord(w) {
  if (WORD[w.toLowerCase()]) return WORD[w.toLowerCase()];
  if (/^[A-Z]{1,4}$/.test(w)) return spell(w);                   // BOQ, AIT, HR, PDF, LC, ERP, PO
  if (/^[A-Z]{2,4}s$/.test(w)) return spell(w.slice(0, -1)) + 'স'; // BOQs
  missing.add(w);
  return w;
}

/** Text for the Bangla voice. */
export function sayBn(text) {
  return text
    .replace(/@/g, ' অ্যাট ')
    .replace(/&/g, ' অ্যান্ড ')
    .replace(/ \/ /g, ' ')
    .replace(/[A-Za-z]+/g, bnWord)
    .replace(/ {2,}/g, ' ');
}

/** Text for the English voice: acronyms read letter by letter. */
export const sayEn = text => text.replace(/\b(BOQ|AIT|BIN|TIN|PO|LC|ERP|HR|PDF|API)(s?)\b/g, (_, a, s) => a.split('').join(' ') + s);

/** English words the Bangla voice met with no spelling (they are read as written). */
export const unspelled = () => [...missing];
