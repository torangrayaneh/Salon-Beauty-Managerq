import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AppState, BackHandler, Image, KeyboardAvoidingView, Modal, Platform, SafeAreaView, ScrollView, Switch,
  StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useFonts } from "expo-font";
import { Vazirmatn_400Regular } from "@expo-google-fonts/vazirmatn";
import * as SQLite from "expo-sqlite";
import * as Application from "expo-application";
import nacl from "tweetnacl";
import { KJUR, KEYUTIL } from "jsrsasign";
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import * as SMS from "expo-sms";
import * as FileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import CryptoJS from "crypto-js";
import * as Notifications from "expo-notifications";
import { SvgXml } from "react-native-svg";
import { getBankInfoWithCardNumber } from "ir-banks-info";

(Text as any).defaultProps = { ...(Text as any).defaultProps, style: [{ fontFamily: "Vazirmatn_400Regular" }, (Text as any).defaultProps?.style] };
(TextInput as any).defaultProps = { ...(TextInput as any).defaultProps, style: [{ fontFamily: "Vazirmatn_400Regular" }, (TextInput as any).defaultProps?.style] };

type Customer = { id: number; name: string; phone: string; note: string };
type CustomerSession = { id:number; customer_id:number; service_title:string; notes:string; session_date:string };
type CustomerPhoto = { id:number; customer_id:number; session_id:number; photo_type:"before"|"after"; uri:string; created_at:string };
type Service = { id: number; title: string; price?: number; duration: number };
type Appointment = { id: number; customer_id: number; service_id: number; date: string; time: string; status: string; customer_name?: string; phone?: string; service_title?: string; price?: number; paid_total?: number; completed_at?: string; duration?: number };
type Expense = { id: number; title: string; amount: number; date: string; note: string };
type Payment = { id: number; appointment_id: number; amount: number; method: string; paid_at: string };
type DaySegment = { kind: "free" | "busy" | "past"; start: string; end: string; appointment?: Appointment };
const toMinutes = (time: string) => { const [h,m]=time.split(":").map(Number); return (h||0)*60+(m||0); };
const fromMinutes = (minutes: number) => String(Math.floor(minutes/60)).padStart(2,"0")+":"+String(minutes%60).padStart(2,"0");
function buildDayTimeline(items: Appointment[], dayDate?: string, now: Date = new Date()): DaySegment[] {
  const opening=7*60, closing=24*60;
  const isToday=dayDate===localISO(now);
  const current=now.getHours()*60+now.getMinutes();
  const booked=items
    .filter(a=>a.status!=="لغو")
    .map(a=>({a,start:toMinutes(a.time),end:Math.min(closing,toMinutes(a.time)+Math.max(30,Number(a.duration)||60))}))
    .filter(x=>x.end>opening&&x.start<closing)
    .sort((a,b)=>a.start-b.start);
  const boundaries=new Set<number>([opening,closing]);
  if(isToday&&current>opening&&current<closing) boundaries.add(current);
  for(const item of booked){
    boundaries.add(Math.max(opening,item.start));
    boundaries.add(Math.min(closing,item.end));
  }
  const points=Array.from(boundaries).sort((a,b)=>a-b);
  const result:DaySegment[]=[];
  for(let i=0;i<points.length-1;i++){
    const start=points[i], end=points[i+1];
    if(end<=start) continue;
    // A booked appointment always takes precedence over elapsed/free time.
    const booking=booked.find(x=>x.start<end&&x.end>start);
    const kind:DaySegment["kind"]=booking ? "busy" : (isToday&&end<=current ? "past" : "free");
    const previous=result[result.length-1];
    if(previous&&previous.kind===kind&&((kind!=="busy")||previous.appointment?.id===booking?.a.id)&&toMinutes(previous.end)===start){
      previous.end=fromMinutes(end);
    }else{
      result.push({kind,start:fromMinutes(start),end:fromMinutes(end),...(booking?{appointment:booking.a}:{})});
    }
  }
  return result;
}

const db = SQLite.openDatabaseSync("salon-manager.db");
const PURPLE = "#4B2368";
const INK = "#271B35";
const MUTED = "#82778D";
const DEFAULT_SERVICE_NAMES = ["کوتاهی مو","رنگ و مش","هایلایت","کراتین و احیا","براشینگ و شینیون","میکاپ","اصلاح و ابرو","کاشت و ترمیم ناخن","مانیکور و پدیکور","پاکسازی پوست","سایر خدمات"];
const DEFAULT_EXPENSE_TITLES = ["اجاره سالن","شارژ ساختمان","آب","برق","گاز","اینترنت و تلفن","خرید مواد و لوازم مصرفی","تعمیرات و نگهداری","حقوق و دستمزد","تبلیغات","سایر هزینه‌ها"];
const BG = "#F7F3FA";
const GOLD = "#C9A45C";
const LEGACY_ED25519_PUBLIC_KEY = "nUBJKOxHxuZJrHjlGvy/tt3UmcrA+A3NHSRzUmTg478=";
const LICENSE_RSA_PUBLIC_KEY_B64 = "MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAv6aFuZXVqr/pNEzU8iBms0e3DomGjE3HR/S1vRZoHmmmdANqbwi4AzmQ2JNtpSj/3XKimxFTIeMMBcj+5tfP51pWqdseStfjyhz55QKtnvcGSKtLHKmgswLQV8DwOtL5xEDF1/3y9a3fS6iEnbosK8GZMryyhyAx4asyq5Gn5xRIf5ovekl0U8lAkbSwpra8AELmyv6QGBNa1TDEtBSNoq4CVPTqdE2dqe6BCPjhmQvtwdrL/l7xuZdOgWquNTs390irPfnSQOgDGKaD2EeMrAlChB2d5/HoBHNmXN+gAXBg9+b+qJG2z+pVXRA0KrbiehK7IAEKIMu9Bb625WIdcMOcH8VQJrNTZMVFPB84YGj/YEOpQLUrTTJkbSkZJTg0E/ZWs7mWlAf4nn48p9YoPxj6MZu/HOUbSoT11ZRsDMnWw2mu5CjleyJJt2PXksJuwbR/7y0cqyDav5/ag2QJLpMyHi8SspXGJMU/RbxiW1IdATRaLxHjevgung1hk8mbAgMBAAE=";
const TRIAL_LENGTH_MS = 10 * 24 * 60 * 60 * 1000;
const PASSWORD_KDF_ITERATIONS = 120000;
const PASSWORD_LOCK_THRESHOLD = 5;
const PASSWORD_LOCK_BASE_MS = 30 * 1000;
const DEFAULT_SMS_TEMPLATE = "مشتری گرامی {نام_مشتری}، نوبت شما در سالن {نام_سالن} در تاریخ {تاریخ} ({روز}) ساعت {ساعت} برای خدمت {خدمت} ثبت شده است. منتظر دیدار شما هستیم.";
function verifySalonLicense(code: string, deviceId: string, phone: string) {
  try {
    const normalized=(v:string)=>v.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^0-9]/g,"");
    // Backward compatibility: retain validation for any older SALON1 Ed25519 codes.
    if (code.trim().startsWith("SALON1.")) {
      const parts=code.trim().split(".");
      if(parts.length!==3) return false;
      const payloadB64=parts[1].replace(/-/g,"+").replace(/_/g,"/");
      const payload=JSON.parse(CryptoJS.enc.Utf8.stringify(CryptoJS.enc.Base64.parse(payloadB64)));
      const bytes=(word: CryptoJS.lib.WordArray) => { const out=new Uint8Array(word.sigBytes); for(let i=0;i<word.sigBytes;i++) out[i]=(word.words[i>>>2] >>> (24-(i%4)*8)) & 255; return out; };
      const message=new Uint8Array(parts[1].split("").map(ch=>ch.charCodeAt(0)));
      const signature=bytes(CryptoJS.enc.Base64.parse(parts[2]));
      const publicKey=bytes(CryptoJS.enc.Base64.parse(LEGACY_ED25519_PUBLIC_KEY));
      return nacl.sign.detached.verify(message,signature,publicKey) && payload.deviceId===deviceId && normalized(payload.phone)===normalized(phone) && !!payload.owner;
    }
    // New SALON2 certificates use the same protected RSA key as the existing vault issuer.
    const raw=code.trim();
    if(!raw.startsWith("SALON2:")) return false;
    const parts=raw.slice("SALON2:".length).split(".");
    if(parts.length!==2 || !parts[0] || !parts[1]) return false;
    const decodeBase64Url=(value:string)=>{
      const standard=value.replace(/-/g,"+").replace(/_/g,"/");
      return CryptoJS.enc.Base64.parse(standard+"=".repeat((4-standard.length%4)%4));
    };
    const payloadText=CryptoJS.enc.Utf8.stringify(decodeBase64Url(parts[0]));
    if(!payloadText) return false;
    const payload=JSON.parse(payloadText);
    const signatureWord=decodeBase64Url(parts[1]);
    const signatureHex=CryptoJS.enc.Hex.stringify(signatureWord);
    const pem="-----BEGIN PUBLIC KEY-----\n"+LICENSE_RSA_PUBLIC_KEY_B64.match(/.{1,64}/g)!.join("\n")+"\n-----END PUBLIC KEY-----";
    const verifier=new KJUR.crypto.Signature({alg:"SHA256withRSA"});
    verifier.init(KEYUTIL.getKey(pem));
    verifier.updateString(payloadText);
    const signatureValid=verifier.verify(signatureHex);
    return signatureValid &&
      payload.productId==="salon-beauty-manager" &&
      payload.applicationId==="com.torangrayaneh.salonmanager" &&
      payload.licenseType==="lifetime" && payload.maxDevices===1 &&
      payload.deviceId===deviceId &&
      normalized(payload.phone)===normalized(phone) &&
      typeof payload.owner==="string" && payload.owner.trim().length>0 &&
      typeof payload.licenseId==="string" && payload.licenseId.length>=8 &&
      Number.isSafeInteger(Number(payload.issuedAt)) && Number(payload.issuedAt)>0 && Number(payload.issuedAt)<=Date.now()+5*60*1000;
  } catch { return false; }
}
async function derivePbkdf2Sha256Async(password:string,saltHex:string,iterations:number):Promise<string> {
  const salt=CryptoJS.enc.Hex.parse(saltHex);
  const hmac=CryptoJS.algo.HMAC.create(CryptoJS.algo.SHA256,password);
  const blockIndex=CryptoJS.lib.WordArray.create([1],4);
  hmac.reset();
  let u=hmac.finalize(salt.clone().concat(blockIndex));
  const result=u.clone();
  for(let i=1;i<iterations;i++){
    hmac.reset();
    u=hmac.finalize(u);
    for(let j=0;j<result.words.length;j++) result.words[j]^=u.words[j];
    if(i%1500===0) await new Promise<void>(resolve=>setTimeout(resolve,0));
  }
  result.sigBytes=32;
  result.clamp();
  return result.toString(CryptoJS.enc.Hex);
}
async function createPasswordHash(password:string):Promise<string> {
  const random=await Crypto.getRandomBytesAsync(16);
  const salt=Array.from(random).map(v=>v.toString(16).padStart(2,"0")).join("");
  const derived=await derivePbkdf2Sha256Async(password,salt,PASSWORD_KDF_ITERATIONS);
  return "PBKDF2-SHA256$"+PASSWORD_KDF_ITERATIONS+"$"+salt+"$"+derived;
}
function constantTimeTextEqual(a:string,b:string):boolean {
  if(a.length!==b.length) return false;
  let diff=0; for(let i=0;i<a.length;i++) diff|=a.charCodeAt(i)^b.charCodeAt(i);
  return diff===0;
}
async function verifyPasswordHash(password:string,saved:string):Promise<{valid:boolean;needsUpgrade:boolean}> {
  if(saved.startsWith("PBKDF2-SHA256$")){
    const parts=saved.split("$"); if(parts.length!==4) return {valid:false,needsUpgrade:false};
    const iterations=Number(parts[1]);
    if(!Number.isSafeInteger(iterations)||iterations<100000||iterations>1000000||!/^[0-9a-f]{32}$/i.test(parts[2])||!/^[0-9a-f]{64}$/i.test(parts[3])) return {valid:false,needsUpgrade:false};
    const derived=await derivePbkdf2Sha256Async(password,parts[2],iterations);
    return {valid:constantTimeTextEqual(derived,parts[3].toLowerCase()),needsUpgrade:false};
  }
  // Upgrade existing unsalted SHA-256 hashes after a successful legacy login.
  if(/^[0-9a-f]{64}$/i.test(saved)){
    const legacy=await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256,password);
    return {valid:constantTimeTextEqual(legacy,saved.toLowerCase()),needsUpgrade:true};
  }
  return {valid:false,needsUpgrade:false};
}
const parseAmount = (value: string) => {
  const normalized=value.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/,/g,"").trim();
  const parsed=Number(normalized); return Number.isFinite(parsed)?parsed:0;
};
const formatAmountInput = (value: string) => {
  const normalized=value.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/,/g,"").replace(/[^0-9.]/g,"");
  const parts=normalized.split("."); const whole=(parts.shift()||"").replace(/\B(?=(\d{3})+(?!\d))/g,",");
  return whole+(normalized.includes(".")?"."+parts.join("").slice(0,2):"");
};
const money = (n: number) => new Intl.NumberFormat("fa-IR",{maximumFractionDigits:2}).format(n) + " تومان";
const iranianBankName = (card: string) => {
  const digits=card.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g,"");
  const bins: Record<string,string> = {
    "603799":"بانک ملی ایران","589210":"بانک سپه","627648":"بانک توسعه صادرات","627961":"بانک صنعت و معدن",
    "603770":"بانک کشاورزی","628023":"بانک مسکن","627760":"پست بانک ایران","502908":"بانک توسعه تعاون",
    "627412":"بانک اقتصاد نوین","622106":"بانک پارسیان","502229":"بانک پاسارگاد","627488":"بانک کارآفرین",
    "621986":"بانک سامان","639346":"بانک سینا","639607":"بانک سرمایه","636214":"بانک آینده",
    "505416":"بانک گردشگری","505785":"بانک ایران‌زمین","504172":"بانک قرض‌الحسنه رسالت",
    "606373":"بانک قرض‌الحسنه مهر ایران","610433":"بانک ملت","991975":"بانک ملت","589463":"بانک رفاه کارگران",
    "627381":"بانک انصار","639599":"بانک قوامین","639370":"بانک مهر اقتصاد","628157":"مؤسسه اعتباری توسعه",
    "585983":"بانک تجارت","627353":"بانک تجارت"
  };
  const detected=getBankInfoWithCardNumber(digits);
  return digits.length>=6 ? (detected?.name || bins[digits.slice(0,6)] || "بانک شناسایی نشد") : "";
};
const localISO = (d: Date) => {
  const y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), day=String(d.getDate()).padStart(2,"0");
  return y+"-"+m+"-"+day;
};
const jalaliDate = (iso: string, options: Intl.DateTimeFormatOptions = {day:"numeric",month:"long",year:"numeric"}) => {
  const [y,m,d]=iso.split("-").map(Number);
  if(!y||!m||!d) return "";
  return new Intl.DateTimeFormat("fa-IR",{...options,calendar:"persian",numberingSystem:"arab"}).format(new Date(y,m-1,d,12,0,0));
};
const jalaliMonthKey = (iso: string) => {
  const parts=new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"2-digit",timeZone:"UTC"}).formatToParts(new Date(iso+"T00:00:00Z"));
  const value=(key:string)=>parts.find(p=>p.type===key)?.value||"";
  return value("year")+"-"+value("month").padStart(2,"0");
};
const jalaliToday = () => {
  const now=localISO(new Date());
  return jalaliDate(now,{year:"numeric",month:"2-digit",day:"2-digit"}).replace(/\u200f/g,"").replace(/\u200e/g,"").replace(/-/g,"/");
};
const jalaliToGregorianISO = (input: string): string | null => {
  const normalized=input.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).trim();
  const match=normalized.match(/^(\d{4})[\/.-](\d{1,2})[\/.-](\d{1,2})$/);
  if(!match) return null;
  const jy=Number(match[1]), jm=Number(match[2]), jd=Number(match[3]);
  if(jm<1||jm>12||jd<1||jd>31) return null;
  const formatter=new Intl.DateTimeFormat("en-US-u-ca-persian-nu-latn",{year:"numeric",month:"numeric",day:"numeric",timeZone:"UTC"});
  const start=Date.UTC(jy+621,0,1), end=Date.UTC(jy+623,0,1);
  for(let stamp=start;stamp<end;stamp+=86400000){
    const parts=formatter.formatToParts(new Date(stamp));
    const value=(key:string)=>Number(parts.find(p=>p.type===key)?.value);
    if(value("year")===jy&&value("month")===jm&&value("day")===jd){
      const d=new Date(stamp);
      return d.getUTCFullYear()+"-"+String(d.getUTCMonth()+1).padStart(2,"0")+"-"+String(d.getUTCDate()).padStart(2,"0");
    }
  }
  return null;
};
const weekdayFa = (iso: string) => {
  const [y,m,d]=iso.split("-").map(Number);
  return new Date(y,m-1,d).toLocaleDateString("fa-IR",{weekday:"long"});
};
const weekFromSaturday = (base: Date, offset = 0) => {
  const start=new Date(base.getFullYear(),base.getMonth(),base.getDate());
  start.setDate(start.getDate()+offset*7);
  return Array.from({length:7},(_,i)=>{const d=new Date(start);d.setDate(start.getDate()+i);return localISO(d);});
};

export default function App() {
  const [fontsLoaded] = useFonts({ Vazirmatn_400Regular });
  const [ready, setReady] = useState(false);
  const [trialStartedAt, setTrialStartedAt] = useState(0);
  const [deviceId, setDeviceId] = useState("");
  const [activated, setActivated] = useState(false);
  const [activationCode, setActivationCode] = useState("");
  const [activationPhone, setActivationPhone] = useState("");
  const [trialClockInvalid, setTrialClockInvalid] = useState(false);
  const tabHistory = useRef<Array<"home"|"customers"|"appointments"|"services"|"reports"|"finance"|"settings"|"about"|"customerFiles">>([]);
  const lastTab = useRef<"home"|"customers"|"appointments"|"services"|"reports"|"finance"|"settings"|"about"|"customerFiles">("home");
  const [locked, setLocked] = useState(true);
  const [salonName, setSalonName] = useState("");
  const [managerName, setManagerName] = useState("");
  const [salonPhone, setSalonPhone] = useState("");
  const [salonAddress, setSalonAddress] = useState("");
  const [salonCardNumber, setSalonCardNumber] = useState("");
  const [salonAccountName, setSalonAccountName] = useState("");
  const [salonMapLink, setSalonMapLink] = useState("");
  const [profileEditing, setProfileEditing] = useState(false);
  const [salonInfoShareType, setSalonInfoShareType] = useState<"card"|"location"|null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const [remindersEnabled, setRemindersEnabled] = useState(true);
  const [smsTemplate, setSmsTemplate] = useState(DEFAULT_SMS_TEMPLATE);
  const [smsTemplateDraft, setSmsTemplateDraft] = useState(DEFAULT_SMS_TEMPLATE);
  const [smsTemplateOpen, setSmsTemplateOpen] = useState(false);
  const [reminderOffsets, setReminderOffsets] = useState<number[]>([1440,120,30]);
  const [reminderSettingsOpen, setReminderSettingsOpen] = useState(false);
  const [smsConfirmAppointment, setSmsConfirmAppointment] = useState<Appointment|null>(null);
  const [hasPassword, setHasPassword] = useState(false);
  const [password, setPassword] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const unlockBusy = useRef(false);
  // Delay auto-lock so brief Android background transitions (system dialogs,
  // permission prompts, SMS/notification handoffs) do not eject the user.
  const backgroundLockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [tab, setTab] = useState<"home"|"customers"|"appointments"|"services"|"reports"|"finance"|"settings"|"about"|"customerFiles">("home");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [appAlert, setAppAlert] = useState<{title:string;message:string;buttons:Array<{text:string;style?:"default"|"cancel"|"destructive";onPress?:()=>void}>} | null>(null);
  function showAlert(title:string,message?:string,buttons?:Array<{text:string;style?:"default"|"cancel"|"destructive";onPress?:()=>void}>) {
    setAppAlert({title,message:message||"",buttons:buttons?.length?buttons:[{text:"باشه"}]});
  }
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [profileCustomerId, setProfileCustomerId] = useState<number|null>(null);
  const [profileSessions, setProfileSessions] = useState<CustomerSession[]>([]);
  const [profilePhotos, setProfilePhotos] = useState<CustomerPhoto[]>([]);
  const [newSessionTitle, setNewSessionTitle] = useState("");
  const [newSessionNotes, setNewSessionNotes] = useState("");
  const [services, setServices] = useState<Service[]>([]);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [expenseCategories, setExpenseCategories] = useState<string[]>(DEFAULT_EXPENSE_TITLES);
  const [expenseTitle, setExpenseTitle] = useState("");
  const [expenseAmount, setExpenseAmount] = useState("");
  const [expenseDate, setExpenseDate] = useState(jalaliToday());
  const [expenseNote, setExpenseNote] = useState("");
  const [expenseDropdownOpen, setExpenseDropdownOpen] = useState(false);
  const [editExpenseId, setEditExpenseId] = useState<number|null>(null);
  const [modal, setModal] = useState<"customer"|"service"|"appointment"|"payment"|"expense"|null>(null);
  const [editCustomerId, setEditCustomerId] = useState<number|null>(null);
  const [editServiceId, setEditServiceId] = useState<number|null>(null);
  const [editAppointmentId, setEditAppointmentId] = useState<number|null>(null);
  const [paymentAppointment, setPaymentAppointment] = useState<Appointment|null>(null);
  const [paymentHistory, setPaymentHistory] = useState<Payment[]>([]);
  const [editPaymentId, setEditPaymentId] = useState<number|null>(null);
  useEffect(()=>{if(modal==="appointment" && editAppointmentId===null){setDate(localISO(new Date()));setTime("");setWeekOffset(0);}},[modal,editAppointmentId]);
  const [completedHour, setCompletedHour] = useState("10");
  const [completedMinute, setCompletedMinute] = useState("00");
  const [paymentAmount, setPaymentAmount] = useState("0");
  const [serviceCost, setServiceCost] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("نقدی");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [note, setNote] = useState("");
  const [serviceTitle, setServiceTitle] = useState("");
  const [price, setPrice] = useState("");
  const [duration, setDuration] = useState("60");
  const [customerId, setCustomerId] = useState("");
  const [appointmentCustomerQuery, setAppointmentCustomerQuery] = useState("");
  const [returnToAppointment, setReturnToAppointment] = useState(false);
  const [serviceId, setServiceId] = useState("");
  const [serviceDropdownOpen, setServiceDropdownOpen] = useState(false);
  const [date, setDate] = useState(localISO(new Date()));
  const [time, setTime] = useState("");
  const [liveNow, setLiveNow] = useState(new Date());
  const detectedBankInfo = useMemo(() => {
    const digits=salonCardNumber.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\D/g,"");
    return digits.length>=6 ? getBankInfoWithCardNumber(digits) : null;
  },[salonCardNumber]);
  useEffect(()=>{const timer=setInterval(()=>setLiveNow(new Date()),1000);return ()=>clearInterval(timer);},[]);
  useEffect(()=>{
    const subscription=AppState.addEventListener("change",state=>{
      if(state==="background"){
        if(backgroundLockTimer.current) clearTimeout(backgroundLockTimer.current);
        backgroundLockTimer.current=setTimeout(()=>{
          setPassword("");
          setLocked(true);
          backgroundLockTimer.current=null;
        },30000);
      }else if(state==="active"){
        if(backgroundLockTimer.current) clearTimeout(backgroundLockTimer.current);
        backgroundLockTimer.current=null;
      }
    });
    return ()=>{
      subscription.remove();
      if(backgroundLockTimer.current) clearTimeout(backgroundLockTimer.current);
      backgroundLockTimer.current=null;
    };
  },[]);
  const [weekOffset, setWeekOffset] = useState(0);
  const weekDates = useMemo(() => weekFromSaturday(new Date(),weekOffset), [weekOffset]);
  const timeSlots = useMemo(() => Array.from({length:35},(_,i)=>{const n=420+i*30;return String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");}), []);

  useEffect(() => {
    (async () => {
      db.execSync(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS customers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, phone TEXT NOT NULL, note TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS services (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, price INTEGER NOT NULL, duration INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS appointments (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, service_id INTEGER NOT NULL, date TEXT NOT NULL, time TEXT NOT NULL, status TEXT DEFAULT 'ثبت‌شده');
        CREATE TABLE IF NOT EXISTS payments (id INTEGER PRIMARY KEY AUTOINCREMENT, appointment_id INTEGER NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL, paid_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS expenses (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, amount INTEGER NOT NULL, date TEXT NOT NULL, note TEXT DEFAULT '');
        CREATE TABLE IF NOT EXISTS expense_categories (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL COLLATE NOCASE UNIQUE);
        CREATE TABLE IF NOT EXISTS appointment_reminders (id INTEGER PRIMARY KEY AUTOINCREMENT, appointment_id INTEGER NOT NULL, notification_id TEXT NOT NULL, minutes_before INTEGER NOT NULL);
        CREATE TABLE IF NOT EXISTS customer_sessions (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, service_title TEXT DEFAULT '', notes TEXT DEFAULT '', session_date TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS customer_photos (id INTEGER PRIMARY KEY AUTOINCREMENT, customer_id INTEGER NOT NULL, session_id INTEGER NOT NULL, photo_type TEXT NOT NULL CHECK(photo_type IN ('before','after')), uri TEXT NOT NULL, created_at TEXT NOT NULL);
      `);
      const appointmentColumns = db.getAllSync<{name:string}>("PRAGMA table_info(appointments)");
      if (!appointmentColumns.some(col=>col.name==="completed_at")) db.execSync("ALTER TABLE appointments ADD COLUMN completed_at TEXT DEFAULT ''");
      if (!appointmentColumns.some(col=>col.name==="price")) {
        db.execSync("ALTER TABLE appointments ADD COLUMN price INTEGER NOT NULL DEFAULT 0");
        db.execSync("UPDATE appointments SET price=COALESCE((SELECT price FROM services WHERE services.id=appointments.service_id),0)");
      }
      DEFAULT_EXPENSE_TITLES.forEach(title=>db.runSync("INSERT OR IGNORE INTO expense_categories (title) VALUES (?)",title));
      const serviceCount = db.getFirstSync<{count:number}>("SELECT COUNT(*) AS count FROM services");
      if (!serviceCount?.count) {
        DEFAULT_SERVICE_NAMES.forEach(title => db.runSync("INSERT INTO services (title,price,duration) VALUES (?,?,?)", title, 0, 60));
      }
      const [saved, savedSalonName, savedManagerName, savedSalonPhone, savedSalonAddress, savedSalonCardNumber, savedSalonAccountName, savedSalonMapLink, savedTrialStart, savedDevice, savedLicense, savedLastSeen, savedReminders, savedReminderOffsets, savedLicensePhone] = await Promise.all([
        SecureStore.getItemAsync("salon_password_hash"),
        SecureStore.getItemAsync("salon_profile_name"),
        SecureStore.getItemAsync("salon_profile_manager"),
        SecureStore.getItemAsync("salon_profile_phone"),
        SecureStore.getItemAsync("salon_profile_address"),
        SecureStore.getItemAsync("salon_profile_card_number"),
        SecureStore.getItemAsync("salon_profile_account_name"),
        SecureStore.getItemAsync("salon_profile_map_link"),
        SecureStore.getItemAsync("salon_trial_started_at"),
        SecureStore.getItemAsync("salon_device_id"),
        SecureStore.getItemAsync("salon_activation_license"),
        SecureStore.getItemAsync("salon_trial_last_seen"),
        SecureStore.getItemAsync("salon_reminders_enabled"),
        SecureStore.getItemAsync("salon_reminder_offsets"),
        SecureStore.getItemAsync("salon_license_phone")
      ]);
      setHasPassword(!!saved);
      setSalonName(savedSalonName || "");
      setManagerName(savedManagerName || "");
      setSalonPhone(savedSalonPhone || "");
      setSalonAddress(savedSalonAddress || "");
      setSalonCardNumber(savedSalonCardNumber || "");
      setSalonAccountName(savedSalonAccountName || "");
      setSalonMapLink(savedSalonMapLink || "");
      setRemindersEnabled(savedReminders !== "false");
      const savedSmsTemplate=await SecureStore.getItemAsync("salon_sms_template");
      setSmsTemplate(savedSmsTemplate || DEFAULT_SMS_TEMPLATE);
      setSmsTemplateDraft(savedSmsTemplate || DEFAULT_SMS_TEMPLATE);
      try { const parsed=JSON.parse(savedReminderOffsets||"[1440,120,30]"); setReminderOffsets(Array.isArray(parsed)?parsed.filter((v:number)=>[1440,120,30].includes(v)):[1440,120,30]); } catch { setReminderOffsets([1440,120,30]); }
      setActivationPhone(savedLicensePhone || savedSalonPhone || "");
      const stableDeviceId=savedDevice || await Application.getAndroidId() || await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, String(Date.now())+"-"+String(Math.random())+"-"+Platform.OS);
      if(!savedDevice) await SecureStore.setItemAsync("salon_device_id",stableDeviceId);
      setDeviceId(stableDeviceId);
      const now=Date.now();
      const parsedTrialStart=Number(savedTrialStart);
      const validTrialStart=Number.isSafeInteger(parsedTrialStart)&&parsedTrialStart>0&&parsedTrialStart<=now+5*60*1000;
      const start=validTrialStart?parsedTrialStart:now;
      if(!savedTrialStart) await SecureStore.setItemAsync("salon_trial_started_at",String(start));
      else if(!validTrialStart) setTrialClockInvalid(true);
      setTrialStartedAt(start);
      const parsedLastSeen=Number(savedLastSeen);
      const validLastSeen=Number.isSafeInteger(parsedLastSeen)&&parsedLastSeen>0;
      const lastSeen=validLastSeen?parsedLastSeen:now;
      if((validLastSeen&&now+5*60*1000<lastSeen)||(!!savedLastSeen&&!validLastSeen)) setTrialClockInvalid(true);
      await SecureStore.setItemAsync("salon_trial_last_seen",String(Math.max(now,lastSeen)));
      if(savedLicense && verifySalonLicense(savedLicense,stableDeviceId,savedLicensePhone||savedSalonPhone||"")) setActivated(true);
      await refresh();
      setReady(true);
      if (saved) await biometric();
    })().catch(e => showAlert("خطا", String(e)));
  }, []);

  async function refresh() {
    setCustomers(db.getAllSync<Customer>("SELECT * FROM customers ORDER BY name"));
    setServices(db.getAllSync<Service>("SELECT * FROM services ORDER BY title"));
    setAppointments(db.getAllSync<Appointment>(`SELECT a.*, c.name customer_name, c.phone, s.title service_title, COALESCE(a.price,0) AS price,
      COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.appointment_id=a.id),0) AS paid_total, s.duration
      FROM appointments a JOIN customers c ON c.id=a.customer_id JOIN services s ON s.id=a.service_id
      ORDER BY a.date DESC, a.time DESC`));
    setExpenses(db.getAllSync<Expense>("SELECT * FROM expenses ORDER BY date DESC, id DESC"));
    setExpenseCategories(db.getAllSync<{title:string}>("SELECT title FROM expense_categories ORDER BY title").map(x=>x.title));
  }

  useEffect(() => {
    const subscription = Notifications.addNotificationResponseReceivedListener(async response => {
      const data = response.notification.request.content.data as { type?: string; phone?: string; smsBody?: string };
      if (data.type === "sms-reminder" && data.phone && data.smsBody) {
        if (await SMS.isAvailableAsync()) await SMS.sendSMSAsync([data.phone], data.smsBody);
        else showAlert("پیامک در دسترس نیست", "امکان باز کردن برنامه پیامک روی این دستگاه فراهم نیست.");
      }
    });
    return () => subscription.remove();
  }, []);

  async function unlock() {
    if(unlockBusy.current) return;
    unlockBusy.current=true;
    setUnlocking(true);
    // Let React paint the progress state before beginning the CPU-intensive KDF.
    await new Promise<void>(resolve=>setTimeout(resolve,40));
    try {
      const now=Date.now();
      const lockedUntil=Number(await SecureStore.getItemAsync("salon_login_locked_until")||"0");
      if(Number.isFinite(lockedUntil)&&lockedUntil>now){
        return showAlert("ورود موقتاً مسدود است",`برای امنیت، ${Math.ceil((lockedUntil-now)/1000)} ثانیه دیگر تلاش کنید.`);
      }
      const saved=await SecureStore.getItemAsync("salon_password_hash");
      if(!saved){
        if(password.trim().length<4) return showAlert("رمز نامعتبر","رمز اصلی باید حداقل ۴ رقم یا نویسه باشد.");
        const hash=await createPasswordHash(password);
        await SecureStore.setItemAsync("salon_password_hash",hash);
        await SecureStore.setItemAsync("salon_login_failures","0");
        await SecureStore.deleteItemAsync("salon_login_locked_until");
        setHasPassword(true);setPassword("");setLocked(false);return;
      }
      const verification=await verifyPasswordHash(password,saved);
      if(verification.valid){
        if(verification.needsUpgrade) await SecureStore.setItemAsync("salon_password_hash",await createPasswordHash(password));
        await SecureStore.setItemAsync("salon_login_failures","0");
        await SecureStore.deleteItemAsync("salon_login_locked_until");
        setPassword("");setLocked(false);
      }else{
        const failures=Number(await SecureStore.getItemAsync("salon_login_failures")||"0")+1;
        await SecureStore.setItemAsync("salon_login_failures",String(failures));
        if(failures>=PASSWORD_LOCK_THRESHOLD){
          const lockSteps=Math.floor((failures-PASSWORD_LOCK_THRESHOLD)/5);
          const lockMs=Math.min(15*60*1000,PASSWORD_LOCK_BASE_MS*Math.pow(2,lockSteps));
          await SecureStore.setItemAsync("salon_login_locked_until",String(Date.now()+lockMs));
          setPassword("");
          showAlert("ورود موقتاً مسدود شد",`تعداد تلاش‌های ناموفق زیاد است. ${Math.ceil(lockMs/1000)} ثانیه بعد دوباره تلاش کنید.`);
        }else showAlert("رمز اشتباه است",`رمز واردشده صحیح نیست. تلاش باقی‌مانده: ${PASSWORD_LOCK_THRESHOLD-failures}`);
      }
    }catch(e){showAlert("خطای ورود","بررسی رمز انجام نشد: "+String(e));}
    finally{unlockBusy.current=false;setUnlocking(false);}
  }

  async function biometric() {
    const compatible = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!compatible || !enrolled) return showAlert("اثر انگشت", "قابلیت اثر انگشت روی گوشی فعال نیست.");
    const result = await LocalAuthentication.authenticateAsync({ promptMessage: "باز کردن مدیریت سالن", cancelLabel: "انصراف" });
    if (result.success) { setPassword(""); setLocked(false); }
  }

  function saveCustomer() {
    if (!name.trim()) return showAlert("اطلاعات ناقص", "نام مشتری را وارد کنید.");
    if (editCustomerId !== null) {
      db.runSync("UPDATE customers SET name=?, phone=?, note=? WHERE id=?", name.trim(), phone.trim(), note.trim(), editCustomerId);
      clearForm(); setModal(null); refresh();
      showAlert("ویرایش انجام شد", "مشخصات مشتری به‌روزرسانی شد.");
      return;
    }
    db.runSync("INSERT INTO customers (name,phone,note) VALUES (?,?,?)", name.trim(), phone.trim(), note.trim());
    const inserted = db.getFirstSync<{id:number}>("SELECT last_insert_rowid() AS id");
    const savedName=name.trim();
    setName(""); setPhone(""); setNote("");
    refresh();
    if (returnToAppointment && inserted?.id) {
      setCustomerId(String(inserted.id)); setAppointmentCustomerQuery(savedName); setReturnToAppointment(false); setModal("appointment");
    } else { setModal(null); }
  }
  function saveService() {
    if (!serviceTitle.trim()) return showAlert("اطلاعات ناقص", "نام نوع خدمات را وارد کنید.");
    if (editServiceId !== null) {
      db.runSync("UPDATE services SET title=?, duration=? WHERE id=?", serviceTitle.trim(), Math.max(1, Number(duration)||60), editServiceId);
      clearForm(); setModal(null); refresh();
      showAlert("ویرایش انجام شد", "اطلاعات خدمت به‌روزرسانی شد.");
      return;
    }
    db.runSync("INSERT INTO services (title,price,duration) VALUES (?,?,?)", serviceTitle.trim(), 0, Math.max(1, Number(duration)||60));
    clearForm(); setModal(null); refresh();
  }
  function editCustomer(c: Customer) {
    setEditCustomerId(c.id); setEditServiceId(null);
    setName(c.name); setPhone(c.phone); setNote(c.note||"");
    setModal("customer");
  }
  function editService(v: Service) {
    setEditServiceId(v.id); setEditCustomerId(null);
    setServiceTitle(v.title); setPrice(""); setDuration(String(v.duration));
    setModal("service");
  }
  function deleteCustomer(c: Customer) {
    const linked=db.getFirstSync<{count:number}>("SELECT COUNT(*) AS count FROM appointments WHERE customer_id=?",c.id)?.count||0;
    if (linked>0) return showAlert("امکان حذف نیست", "برای حفظ سوابق نوبت‌ها و پرداخت‌ها، ابتدا نوبت‌های مرتبط را تعیین تکلیف کنید. می‌توانید مشخصات مشتری را ویرایش کنید.");
    showAlert("حذف مشتری", "آیا از حذف «"+c.name+"» مطمئن هستید؟", [
      {text:"انصراف",style:"cancel"},
      {text:"حذف",style:"destructive",onPress:()=>{db.runSync("DELETE FROM customers WHERE id=?",c.id);refresh();}}
    ]);
  }
  function refreshCustomerFile(customerId:number) {
    setProfileSessions(db.getAllSync<CustomerSession>("SELECT * FROM customer_sessions WHERE customer_id=? ORDER BY session_date DESC,id DESC",customerId));
    setProfilePhotos(db.getAllSync<CustomerPhoto>("SELECT * FROM customer_photos WHERE customer_id=? ORDER BY created_at DESC,id DESC",customerId));
  }
  function openCustomerFile(customer:Customer) {
    setProfileCustomerId(customer.id); refreshCustomerFile(customer.id);
    setNewSessionTitle("");setNewSessionNotes("");setTab("customerFiles");
  }
  function createCustomerSession() {
    if(profileCustomerId===null) return;
    if(!newSessionTitle.trim()&&!newSessionNotes.trim()) return showAlert("اطلاعات جلسه","عنوان خدمت یا یادداشت جلسه را وارد کنید.");
    db.runSync("INSERT INTO customer_sessions (customer_id,service_title,notes,session_date) VALUES (?,?,?,?)",profileCustomerId,newSessionTitle.trim(),newSessionNotes.trim(),localISO(new Date()));
    setNewSessionTitle("");setNewSessionNotes("");refreshCustomerFile(profileCustomerId);
    showAlert("جلسه ثبت شد","اکنون می‌توانید تصاویر قبل و بعد را مستقیماً با دوربین ثبت کنید.");
  }
  async function captureCustomerPhoto(sessionId:number,photoType:"before"|"after") {
    if(profileCustomerId===null) return;
    showAlert("رضایت ثبت تصویر","پیش از باز کردن دوربین، رضایت مشتری برای ثبت و نگهداری تصویر را دریافت کنید.",[
      {text:"انصراف",style:"cancel"},
      {text:"مشتری رضایت دارد",onPress:async()=>{
        try {
          const permission=await ImagePicker.requestCameraPermissionsAsync();
          if(!permission.granted) return showAlert("اجازه دوربین لازم است","برای ثبت تصویر پرونده، دسترسی دوربین را فعال کنید.");
          const result=await ImagePicker.launchCameraAsync({mediaTypes:["images"],allowsEditing:false,quality:0.85});
          if(result.canceled||!result.assets?.[0]?.uri) return;
          const root=FileSystem.documentDirectory;
          if(!root) return showAlert("ذخیره‌سازی در دسترس نیست","فضای خصوصی برنامه برای ذخیره تصویر در دسترس نیست.");
          const folder=root+"customer-files/"; const folderInfo=await FileSystem.getInfoAsync(folder); if(!folderInfo.exists) await FileSystem.makeDirectoryAsync(folder,{intermediates:true});
          const asset=result.assets[0];
          const extension=(asset.uri.match(/\.([a-zA-Z0-9]+)(?:\?|$)/)?.[1]||"jpg").toLowerCase();
          const destination=folder+"customer-"+profileCustomerId+"-session-"+sessionId+"-"+photoType+"-"+Date.now()+"."+extension;
          await FileSystem.copyAsync({from:asset.uri,to:destination});
          db.runSync("INSERT INTO customer_photos (customer_id,session_id,photo_type,uri,created_at) VALUES (?,?,?,?,?)",profileCustomerId,sessionId,photoType,destination,new Date().toISOString());
          refreshCustomerFile(profileCustomerId);
          showAlert("تصویر ذخیره شد",photoType==="before"?"تصویر قبل از خدمت در پرونده مشتری ذخیره شد.":"تصویر بعد از خدمت در پرونده مشتری ذخیره شد.");
        } catch(error) { showAlert("خطا در ثبت تصویر",String(error)); }
      }}
    ]);
  }
  function deleteCustomerPhoto(photo:CustomerPhoto) {
    showAlert("حذف تصویر","این تصویر از پرونده مشتری حذف شود؟",[
      {text:"انصراف",style:"cancel"},
      {text:"حذف تصویر",style:"destructive",onPress:async()=>{
        try { await FileSystem.deleteAsync(photo.uri,{idempotent:true}); } catch {}
        db.runSync("DELETE FROM customer_photos WHERE id=?",photo.id);
        if(profileCustomerId!==null) refreshCustomerFile(profileCustomerId);
      }}
    ]);
  }

  function deleteService(v: Service) {
    const linked=db.getFirstSync<{count:number}>("SELECT COUNT(*) AS count FROM appointments WHERE service_id=?",v.id)?.count||0;
    if (linked>0) return showAlert("امکان حذف نیست", "این خدمت در سوابق نوبت‌ها استفاده شده است. برای حفظ تاریخچه، ابتدا نوبت‌های مرتبط را تعیین تکلیف کنید.");
    showAlert("حذف خدمت", "آیا از حذف خدمت «"+v.title+"» مطمئن هستید؟", [
      {text:"انصراف",style:"cancel"},
      {text:"حذف",style:"destructive",onPress:()=>{db.runSync("DELETE FROM services WHERE id=?",v.id);refresh();}}
    ]);
  }
  async function saveAppointment() {
    if (!customerId || !serviceId || !date.trim() || !time.trim()) return showAlert("اطلاعات ناقص", "مشتری، نوع خدمات، تاریخ و ساعت را انتخاب کنید.");
    const selectedAt=new Date(date.trim()+"T"+time.trim()+":00");
    if(!Number.isFinite(selectedAt.getTime()) || selectedAt.getTime()<=Date.now()) return showAlert("زمان گذشته", "ثبت یا ویرایش نوبت در زمان گذشته امکان‌پذیر نیست. لطفاً ساعت فعلی یا یک زمان آینده را انتخاب کنید.");
    const selectedDuration=Math.max(30,services.find(v=>String(v.id)===serviceId)?.duration||60);
    const start=toMinutes(time), end=start+selectedDuration;
    const conflict=appointments.some(a=>a.id!==editAppointmentId&&a.date===date&&a.status!=="لغو"&&start<toMinutes(a.time)+Math.max(30,a.duration||60)&&end>toMinutes(a.time));
    if(conflict) return showAlert("تداخل نوبت", "این بازه زمانی با نوبت دیگری تداخل دارد. لطفاً ساعت آزاد دیگری انتخاب کنید.");
    if(editAppointmentId!==null){
      db.runSync("UPDATE appointments SET customer_id=?,service_id=?,date=?,time=? WHERE id=?",Number(customerId),Number(serviceId),date.trim(),time.trim(),editAppointmentId);
      const savedAppointment=db.getFirstSync<Appointment>(`SELECT a.*, c.name customer_name, c.phone, s.title service_title FROM appointments a JOIN customers c ON c.id=a.customer_id JOIN services s ON s.id=a.service_id WHERE a.id=?`,editAppointmentId);
      if(savedAppointment) await scheduleAppointmentReminders(savedAppointment);
      clearForm(); setModal(null); refresh();
      showAlert("ویرایش انجام شد","اطلاعات نوبت با موفقیت به‌روزرسانی شد.");
      return;
    }
    db.runSync("INSERT INTO appointments (customer_id,service_id,date,time,price) VALUES (?,?,?,?,0)", Number(customerId), Number(serviceId), date.trim(), time.trim());
    const inserted=db.getFirstSync<{id:number}>("SELECT last_insert_rowid() AS id");
    const savedAppointment=inserted?.id ? db.getFirstSync<Appointment>(`SELECT a.*, c.name customer_name, c.phone, s.title service_title FROM appointments a JOIN customers c ON c.id=a.customer_id JOIN services s ON s.id=a.service_id WHERE a.id=?`,inserted.id) : null;
    if(savedAppointment) await scheduleAppointmentReminders(savedAppointment);
    clearForm(); setModal(null); refresh();
    if(savedAppointment?.phone) setSmsConfirmAppointment(savedAppointment);
    showAlert("نوبت ثبت شد", "نوبت با موفقیت ثبت شد.");
  }
  function editAppointment(a: Appointment) {
    setEditAppointmentId(a.id); setEditCustomerId(null); setEditServiceId(null);
    setCustomerId(String(a.customer_id)); setAppointmentCustomerQuery(a.customer_name||"");
    setServiceId(String(a.service_id)); setDate(a.date); setTime(a.time);
    const dayDiff=Math.floor((new Date(a.date+"T12:00:00").getTime()-new Date(localISO(new Date())+"T12:00:00").getTime())/(7*86400000));
    setWeekOffset(dayDiff); setModal("appointment");
  }
  function deleteAppointment(a: Appointment) {
    showAlert("حذف نوبت","نوبت «"+(a.customer_name||"مشتری")+"» در تاریخ "+jalaliDate(a.date)+" ساعت "+a.time+" حذف شود؟\nسوابق دریافتی مربوط به این نوبت نیز حذف خواهد شد.",[
      {text:"انصراف",style:"cancel"},
      {text:"حذف نوبت",style:"destructive",onPress:async()=>{
        await cancelAppointmentReminders(a.id);
        db.withTransactionSync(()=>{db.runSync("DELETE FROM payments WHERE appointment_id=?",a.id);db.runSync("DELETE FROM appointment_reminders WHERE appointment_id=?",a.id);db.runSync("DELETE FROM appointments WHERE id=?",a.id);});
        refresh(); showAlert("حذف شد","نوبت و سوابق مالی مرتبط با آن حذف شدند.");
      }}
    ]);
  }
  function openPayment(a: Appointment) {
    setPaymentAppointment(a);
    const current=a.completed_at || new Date().toLocaleTimeString("en-GB",{hour:"2-digit",minute:"2-digit"});
    const [hour,minute]=current.split(":");
    setCompletedHour(String(Math.min(23,Math.max(0,Number(hour)||0))).padStart(2,"0"));
    setCompletedMinute(String(Math.floor((Math.min(59,Math.max(0,Number(minute)||0)))/5)*5).padStart(2,"0"));
    setServiceCost(formatAmountInput(String(a.price||0)));
    setPaymentHistory(db.getAllSync<Payment>("SELECT * FROM payments WHERE appointment_id=? ORDER BY paid_at DESC, id DESC",a.id));
    setEditPaymentId(null); setPaymentAmount("0"); setPaymentMethod("نقدی"); setModal("payment");
  }
  function savePayment() {
    if (!paymentAppointment) return;
    const total=Math.max(0,parseAmount(serviceCost));
    const amount=Math.max(0,parseAmount(paymentAmount));
    const selectedPayment=editPaymentId===null?null:paymentHistory.find(p=>p.id===editPaymentId)||null;
    const previousPaid=Math.max(0,(Number(paymentAppointment.paid_total)||0)-(selectedPayment?.amount||0));
    if(total<=0) return showAlert("هزینه نامعتبر","هزینه نهایی خدمات باید بیشتر از صفر باشد.");
    if(previousPaid+amount>total) return showAlert("مبلغ دریافتی بیشتر از هزینه است","مجموع دریافتی جدید و قبلی نباید از هزینه نهایی خدمات بیشتر باشد.");
    const completedAt=completedHour+":"+completedMinute;
    if(editPaymentId!==null && amount===0) {
      return showAlert("حذف سابقه دریافت","آیا این سابقه مالی حذف شود؟ پس از حذف، مانده بدهی مشتری دوباره محاسبه خواهد شد.",[
        {text:"انصراف",style:"cancel"},
        {text:"حذف دریافت",style:"destructive",onPress:()=>{
          db.withTransactionSync(()=>{
            db.runSync("DELETE FROM payments WHERE id=? AND appointment_id=?",editPaymentId,paymentAppointment.id);
            db.runSync("UPDATE appointments SET price=?, completed_at=?, status=? WHERE id=?",total,completedAt,"انجام‌شده",paymentAppointment.id);
          });
          setModal(null);setPaymentAppointment(null);setPaymentHistory([]);setEditPaymentId(null);refresh();
          showAlert("حذف شد","سابقه دریافت حذف شد و مانده بدهی دوباره محاسبه شد.");
        }}
      ]);
    }
    db.withTransactionSync(()=>{
      if(editPaymentId!==null){
        if(amount>0) db.runSync("UPDATE payments SET amount=?, method=? WHERE id=? AND appointment_id=?",amount,paymentMethod,editPaymentId,paymentAppointment.id);
        else db.runSync("DELETE FROM payments WHERE id=? AND appointment_id=?",editPaymentId,paymentAppointment.id);
      }else if (amount>0) db.runSync("INSERT INTO payments (appointment_id,amount,method,paid_at) VALUES (?,?,?,?)",paymentAppointment.id,amount,paymentMethod,new Date().toISOString());
      db.runSync("UPDATE appointments SET price=?, completed_at=?, status=? WHERE id=?",total,completedAt,"انجام‌شده",paymentAppointment.id);
    });
    setModal(null); setPaymentAppointment(null); setPaymentHistory([]); setEditPaymentId(null); refresh();
    const balance=Math.max(0,total-previousPaid-amount);
    showAlert(editPaymentId!==null?"ویرایش شد":"ثبت شد",balance===0?"هزینه خدمات به‌طور کامل تسویه شد.":"اتمام کار ثبت شد. مانده بدهی: "+money(balance));
  }
  function saveExpense() {
    const title=expenseTitle.trim(); const amount=parseAmount(expenseAmount);
    if(!title) return showAlert("عنوان هزینه","عنوان هزینه را انتخاب یا وارد کنید.");
    if(amount<=0) return showAlert("مبلغ نامعتبر","مبلغ هزینه باید بیشتر از صفر باشد.");
    const gregorianDate=jalaliToGregorianISO(expenseDate);
    if(!gregorianDate) return showAlert("تاریخ نامعتبر","تاریخ شمسی را به شکل ۱۴۰۵/۰۹/۲۱ وارد کنید.");
    db.withTransactionSync(()=>{db.runSync("INSERT OR IGNORE INTO expense_categories (title) VALUES (?)",title);if(editExpenseId!==null) db.runSync("UPDATE expenses SET title=?,amount=?,date=?,note=? WHERE id=?",title,amount,gregorianDate,expenseNote.trim(),editExpenseId);else db.runSync("INSERT INTO expenses (title,amount,date,note) VALUES (?,?,?,?)",title,amount,gregorianDate,expenseNote.trim());});
    setExpenseTitle("");setExpenseAmount("");setExpenseDate(jalaliToday());setExpenseNote("");setExpenseDropdownOpen(false);setEditExpenseId(null);setModal(null);refresh();
  }
  function editExpense(item:Expense){setEditExpenseId(item.id);setExpenseTitle(item.title);setExpenseAmount(formatAmountInput(String(item.amount)));setExpenseDate(jalaliDate(item.date,{year:"numeric",month:"2-digit",day:"2-digit"}).replace(/\u200f/g,"").replace(/\u200e/g,"").replace(/-/g,"/"));setExpenseNote(item.note||"");setExpenseDropdownOpen(false);setModal("expense");}
  function deleteExpense(item:Expense){showAlert("حذف هزینه","هزینه «"+item.title+"» حذف شود؟",[{text:"انصراف",style:"cancel"},{text:"حذف",style:"destructive",onPress:()=>{db.runSync("DELETE FROM expenses WHERE id=?",item.id);refresh();}}]);}

  function clearForm() {
    setName(""); setPhone(""); setNote(""); setServiceTitle(""); setPrice(""); setDuration("60");
    setCustomerId(""); setAppointmentCustomerQuery(""); setServiceId(""); setServiceDropdownOpen(false);
    setEditCustomerId(null); setEditServiceId(null); setEditAppointmentId(null);
  }
  async function cancelAppointmentReminders(appointmentId: number) {
    const rows=db.getAllSync<{notification_id:string}>("SELECT notification_id FROM appointment_reminders WHERE appointment_id=?",appointmentId);
    for(const row of rows) {
      try { await Notifications.cancelScheduledNotificationAsync(row.notification_id); } catch {}
    }
    db.runSync("DELETE FROM appointment_reminders WHERE appointment_id=?",appointmentId);
  }

  async function scheduleAppointmentReminders(a: Appointment, offsets: number[] = reminderOffsets, template: string = smsTemplate) {
    await cancelAppointmentReminders(a.id);
    if(!remindersEnabled || a.status==="لغو" || a.status==="انجام‌شده") return;
    let permission=await Notifications.getPermissionsAsync();
    if(!permission.granted) permission=await Notifications.requestPermissionsAsync();
    if(!permission.granted) {
      showAlert("اجازه اعلان لازم است","برای یادآوری نوبت‌ها، اجازه اعلان را برای نوبتیک فعال کنید.");
      return;
    }
    if(Platform.OS==="android") {
      await Notifications.setNotificationChannelAsync("appointment-reminders",{
        name:"یادآور نوبت‌ها",importance:Notifications.AndroidImportance.HIGH,
        vibrationPattern:[0,250,150,250],lightColor:"#6B3FA0"
      });
    }
    const appointmentAt=new Date(a.date+"T"+a.time+":00");
    const smsBody=buildSmsMessage(a,template);
    for(const minutesBefore of offsets) {
      const fireAt=new Date(appointmentAt.getTime()-minutesBefore*60*1000);
      if(fireAt.getTime()<=Date.now()) continue;
      const notificationId=await Notifications.scheduleNotificationAsync({
        content:{
          title:"یادآور نوبتیک",
          body:`یادآوری نوبت ${a.customer_name||"مشتری"} • ${a.time} — برای آماده‌کردن پیامک، اعلان را لمس کنید.`,
          data:{type:"sms-reminder",appointmentId:a.id,phone:a.phone||"",smsBody}
        },
        trigger:{type:Notifications.SchedulableTriggerInputTypes.DATE,date:fireAt,channelId:"appointment-reminders"}
      });
      db.runSync("INSERT INTO appointment_reminders (appointment_id,notification_id,minutes_before) VALUES (?,?,?)",a.id,notificationId,minutesBefore);
    }
  }

  async function updateReminderPreference(value: boolean) {
    setRemindersEnabled(value);
    await SecureStore.setItemAsync("salon_reminders_enabled",value?"true":"false");
    if(value) {
      const upcoming=appointments.filter(a=>a.status!=="لغو"&&a.status!=="انجام‌شده"&&new Date(a.date+"T"+a.time+":00").getTime()>Date.now());
      for(const appointment of upcoming) await scheduleAppointmentReminders(appointment);
      showAlert("یادآور فعال شد","یادآورهای نوبت‌های آینده تنظیم شدند.");
    } else {
      for(const appointment of appointments) await cancelAppointmentReminders(appointment.id);
      showAlert("یادآور غیرفعال شد","یادآورهای زمان‌بندی‌شده لغو شدند.");
    }
  }

  async function toggleReminderOffset(minutes: number) {
    const next=reminderOffsets.includes(minutes)?reminderOffsets.filter(v=>v!==minutes):[...reminderOffsets,minutes].sort((a,b)=>b-a);
    setReminderOffsets(next); await SecureStore.setItemAsync("salon_reminder_offsets",JSON.stringify(next));
    for(const appointment of appointments.filter(a=>a.status!=="لغو"&&a.status!=="انجام‌شده")) await scheduleAppointmentReminders(appointment,next);
  }

  function buildSmsMessage(a: Appointment, template: string = smsTemplate) {
    const values:Record<string,string>={
      "{نام_مشتری}":a.customer_name||"مشتری",
      "{نام_سالن}":salonName||"زیبایی",
      "{تاریخ}":jalaliDate(a.date,{day:"numeric",month:"long",year:"numeric"}),
      "{روز}":weekdayFa(a.date),
      "{ساعت}":a.time,
      "{خدمت}":a.service_title||"ثبت‌شده"
    };
    return Object.entries(values).reduce((message,[token,value])=>message.split(token).join(value),template);
  }

  async function saveSmsTemplate() {
    if(!smsTemplateDraft.trim()) return showAlert("متن پیامک خالی است","لطفاً متن پیامک را وارد کنید.");
    try {
      const value=smsTemplateDraft.trim();
      await SecureStore.setItemAsync("salon_sms_template",value);
      setSmsTemplate(value);
      setSmsTemplateOpen(false);
      for(const appointment of appointments.filter(a=>a.status!=="لغو"&&a.status!=="انجام‌شده")) await scheduleAppointmentReminders(appointment,reminderOffsets,value);
      showAlert("ذخیره شد","متن دلخواه پیامک ذخیره شد و یادآورهای آینده به‌روزرسانی شدند.");
    } catch(e) { showAlert("خطا در ذخیره متن پیامک",String(e)); }
  }

  async function sendReminder(a: Appointment) {
    if (!a.phone) return;
    const message = buildSmsMessage(a);
    const available = await SMS.isAvailableAsync();
    if (!available) return showAlert("پیامک در دسترس نیست", "امکان ارسال پیامک روی این دستگاه فراهم نیست.");
    const result = await SMS.sendSMSAsync([a.phone], message);
    if (Platform.OS==="android") showAlert("پیامک آماده شد", "متن پیامک با تاریخ شمسی در برنامه پیامک باز شد. برای ارسال نهایی، دکمه ارسال را در همان برنامه بزنید.");
    else if (result.result === "sent") showAlert("پیامک", "پیامک ارسال شد.");
    else showAlert("پیامک", "ارسال پیامک لغو شد.");
  }
  async function sendSalonInfoToCustomer(customer: Customer, requestedType?: "card"|"location") {
    const shareType=requestedType || salonInfoShareType;
    const phoneNumber = customer.phone?.trim();
    if (!phoneNumber) return showAlert("شماره تماس موجود نیست", "برای این مشتری شماره تلفن ثبت نشده است.");
    let message = "";
    const [savedAddress,savedCard,savedOwner,savedMapLink]=await Promise.all([
      SecureStore.getItemAsync("salon_profile_address"),
      SecureStore.getItemAsync("salon_profile_card_number"),
      SecureStore.getItemAsync("salon_profile_account_name"),
      SecureStore.getItemAsync("salon_profile_map_link")
    ]);
    const address=(salonAddress.trim()||savedAddress||"").trim();
    const cardValue=(salonCardNumber.trim()||savedCard||"").trim();
    const ownerValue=(salonAccountName.trim()||savedOwner||managerName||"").trim();
    const mapLink=(salonMapLink.trim()||savedMapLink||"").trim();
    if (shareType === "card") {
      const digits = cardValue.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^0-9]/g, "");
      if (digits.length !== 16) return showAlert("شماره کارت ثبت نشده", "شماره کارت ۱۶ رقمی را در تنظیمات ← مشخصات سالن وارد و ذخیره کنید.");
      const accountOwner=ownerValue;
      if(!accountOwner) return showAlert("نام صاحب حساب ثبت نشده", "نام صاحب حساب را در اطلاعات سالن وارد کنید.");
      const bank=iranianBankName(digits);
      message = "مشتری گرامی " + customer.name + "، جهت پرداخت هزینه خدمات سالن " + salonName + " می‌توانید مبلغ را به حساب زیر واریز کنید:\nبانک: " + bank + "\nشماره کارت: " + digits + "\nبه نام: " + accountOwner;
    } else if (shareType === "location") {
      if (!address || !/^https?:\/\//i.test(mapLink)) return showAlert("آدرس یا لوکیشن ثبت نشده", "آدرس کامل و لینک اشتراک‌گذاری نقشه را در تنظیمات ← مشخصات سالن وارد و ذخیره کنید.");
      message = "مشتری گرامی " + customer.name + "، آدرس سالن " + salonName + ":\n" + address + "\nموقعیت مکانی روی نقشه:\n" + mapLink;
    } else return;
    try {
      if (!(await SMS.isAvailableAsync())) return showAlert("پیامک در دسترس نیست", "امکان باز کردن برنامه پیامک روی این دستگاه فراهم نیست.");
      const result = await SMS.sendSMSAsync([phoneNumber], message);
      if (Platform.OS==="android") showAlert("پیامک آماده شد", "متن اطلاعات سالن در برنامه پیامک باز شد. برای ارسال نهایی، دکمه ارسال را در همان برنامه بزنید.");
      else if (result.result === "sent") showAlert("پیامک", "پیام برای مشتری ارسال شد.");
      else showAlert("پیامک", "ارسال پیامک لغو شد.");
    } catch (e) { showAlert("خطا در ارسال", String(e)); }
    finally { setSalonInfoShareType(null); }
  }

  async function saveSalonProfile() {
    if (!salonName.trim()) return showAlert("نام سالن الزامی است", "لطفاً نام سالن را وارد کنید.");
    try {
      await Promise.all([
        SecureStore.setItemAsync("salon_profile_name", salonName.trim()),
        SecureStore.setItemAsync("salon_profile_manager", managerName.trim()),
        SecureStore.setItemAsync("salon_profile_phone", salonPhone.trim()),
        SecureStore.setItemAsync("salon_profile_address", salonAddress.trim()),
        SecureStore.setItemAsync("salon_profile_card_number", salonCardNumber.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^0-9]/g, "")),
        SecureStore.setItemAsync("salon_profile_account_name", salonAccountName.trim()),
        SecureStore.setItemAsync("salon_profile_map_link", salonMapLink.trim())
      ]);
      setProfileEditing(false);
      showAlert("ذخیره شد", "مشخصات سالن با موفقیت ذخیره شد.");
    } catch (e) {
      showAlert("خطا", "ذخیره مشخصات سالن انجام نشد: " + String(e));
    }
  }

  async function deleteSalonProfile() {
    showAlert("حذف مشخصات سالن", "اطلاعات ثبت‌شده سالن از این گوشی حذف شود؟ سوابق مشتریان و نوبت‌ها حذف نمی‌شوند.", [
      {text:"انصراف",style:"cancel"},
      {text:"حذف مشخصات",style:"destructive",onPress:async()=>{
        const keys=["salon_profile_name","salon_profile_manager","salon_profile_address","salon_profile_card_number","salon_profile_account_name","salon_profile_map_link"];
        await Promise.all(keys.map(key=>SecureStore.deleteItemAsync(key)));
        setSalonName("");setManagerName("");setSalonPhone("");setSalonAddress("");setSalonCardNumber("");setSalonAccountName("");setSalonMapLink("");
        setProfileEditing(false);
        showAlert("حذف شد","مشخصات سالن حذف شد؛ برای ثبت اطلاعات جدید دوباره وارد همین بخش شوید.");
      }}
    ]);
  }

  async function exportReports(format: "html"|"excel") {
    try {
      const escapeHtml=(value: unknown) => String(value??"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");
      const table=(title:string,headers:string[],rows:string[][]) => `<h2>${escapeHtml(title)}</h2><table><thead><tr>${headers.map(h=>`<th>${escapeHtml(h)}</th>`).join("")}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(cell=>`<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
      const customerRows=customers.map(v=>[String(v.id),v.name,v.phone,v.note||""]);
      const serviceRows=services.map(v=>[String(v.id),v.title,String(v.duration)+" دقیقه"]);
      const appointmentRows=appointments.map(v=>[v.customer_name||"",v.phone||"",v.service_title||"",jalaliDate(v.date),v.time,v.status,money(v.price||0),money(v.paid_total||0),money(Math.max(0,(v.price||0)-(v.paid_total||0)))]);
      const expenseRows=expenses.map(v=>[v.title,jalaliDate(v.date),money(v.amount),v.note||""]);
      const content=`<!doctype html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>گزارش مدیریت سالن</title><style>body{font-family:Tahoma,Arial,sans-serif;direction:rtl;padding:24px;color:#271B35}h1{color:#6B3FA0}h2{margin-top:28px;color:#6B3FA0}table{border-collapse:collapse;width:100%;margin:12px 0 24px}th,td{border:1px solid #ddd;padding:8px;text-align:right}th{background:#eee5f5}tr:nth-child(even){background:#faf8fc}</style></head><body><h1>گزارش مدیریت سالن زیبایی</h1><p>تاریخ تهیه: ${escapeHtml(new Date().toLocaleDateString("fa-IR"))}</p>${table("مشخصات مشتریان",["شناسه","نام مشتری","تلفن","یادداشت"],customerRows)}${table("فهرست خدمات",["شناسه","عنوان خدمت","مدت"],serviceRows)}${table("سوابق نوبت‌ها و دریافتی",["مشتری","تلفن","خدمت","تاریخ","ساعت","وضعیت","مبلغ خدمت","دریافتی","مانده"],appointmentRows)}${table("هزینه‌های سالن",["عنوان هزینه","تاریخ","مبلغ","توضیحات"],expenseRows)}<h2>خلاصه مالی</h2><p>مجموع دریافتی: ${escapeHtml(money(revenue))}</p><p>مجموع هزینه‌ها: ${escapeHtml(money(expenseTotal))}</p><p>مانده: ${escapeHtml(money(netBalance))}</p></body></html>`;
      const extension=format==="html"?"html":"xls";
      const uri=FileSystem.cacheDirectory+`salon-reports-${Date.now()}.${extension}`;
      await FileSystem.writeAsStringAsync(uri,"\uFEFF"+content,{encoding:FileSystem.EncodingType.UTF8});
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri,{mimeType:format==="html"?"text/html":"application/vnd.ms-excel",dialogTitle:format==="html"?"خروجی گزارش HTML":"خروجی گزارش Excel"});
      else showAlert("گزارش آماده شد","فایل در مسیر "+uri+" ذخیره شد.");
    } catch(e) { showAlert("خطا در تهیه گزارش",String(e)); }
  }

  async function backup() {
    if (backupBusy) return;
    setBackupBusy(true);
    try {
      const payload = {
        format: "nobtik-backup", version: 3, createdAt: new Date().toISOString(),
        salonProfile: { name: salonName, manager: managerName, phone: salonPhone, address: salonAddress, cardNumber: salonCardNumber, accountName: salonAccountName, mapLink: salonMapLink },
        customers: await db.getAllAsync("SELECT * FROM customers"),
        services: await db.getAllAsync("SELECT * FROM services"),
        appointments: await db.getAllAsync("SELECT * FROM appointments"),
        payments: await db.getAllAsync("SELECT * FROM payments"),
        expenses: await db.getAllAsync("SELECT * FROM expenses"),
        expenseCategories: await db.getAllAsync("SELECT * FROM expense_categories")
      };
      await new Promise(resolve => setTimeout(resolve, 50));
      const json = JSON.stringify(payload);
      const baseDirectory = FileSystem.documentDirectory;
      if (!baseDirectory) throw new Error("حافظه داخلی برنامه در دسترس نیست.");
      const backupDirectory = baseDirectory + "Nobtik/Backups/";
      const directoryInfo = await FileSystem.getInfoAsync(backupDirectory);
      if (!directoryInfo.exists) {
        await FileSystem.makeDirectoryAsync(backupDirectory, { intermediates: true });
      }
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      const fileName = "Nobtik-Backup-" + stamp + ".json";
      const uri = backupDirectory + fileName;
      await FileSystem.writeAsStringAsync(uri, json, { encoding: FileSystem.EncodingType.UTF8 });
      const info = await FileSystem.getInfoAsync(uri);
      if (!info.exists || !info.size) throw new Error("فایل پشتیبان ساخته نشد؛ فضای ذخیره‌سازی گوشی را بررسی کنید.");
      showAlert("پشتیبان‌گیری موفق", "نسخه پشتیبان در حافظه داخلی نوبتیک ذخیره شد.\n" + fileName);
    } catch (e) {
      showAlert("خطا در پشتیبان‌گیری", e instanceof Error ? e.message : String(e));
    } finally {
      setBackupBusy(false);
    }
  }


  async function restoreBackup() {
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: ["*/*"], copyToCacheDirectory: true });
      if (picked.canceled || !picked.assets?.[0]) return;
      const fileContent = await FileSystem.readAsStringAsync(picked.assets[0].uri);
      let plain = fileContent;
      if (!fileContent.trim().startsWith("{")) {
        const pass = await SecureStore.getItemAsync("salon_password_hash");
        if (!pass) throw new Error("این فایل پشتیبان قدیمی و رمزگذاری‌شده است؛ برای بازیابی آن رمز اصلی لازم است.");
        if (fileContent.startsWith("NOBTIK2:")) {
          const parts = fileContent.trim().split(":");
          if (parts.length !== 4) throw new Error("ساختار فایل پشتیبان معتبر نیست.");
          const salt = CryptoJS.enc.Base64.parse(parts[1]);
          const iv = CryptoJS.enc.Base64.parse(parts[2]);
          const ciphertext = CryptoJS.enc.Base64.parse(parts[3]);
          const key = CryptoJS.PBKDF2(pass, salt, { keySize: 256 / 32, iterations: 120000, hasher: CryptoJS.algo.SHA256 });
          plain = CryptoJS.AES.decrypt({ ciphertext } as CryptoJS.lib.CipherParams, key, {
            iv, mode: CryptoJS.mode.CBC, padding: CryptoJS.pad.Pkcs7
          }).toString(CryptoJS.enc.Utf8);
        } else {
          plain = CryptoJS.AES.decrypt(fileContent, pass).toString(CryptoJS.enc.Utf8);
        }
      }
      if (!plain) throw new Error("فایل پشتیبان قابل خواندن نیست یا رمز فایل قدیمی اشتباه است.");
      const data = JSON.parse(plain) as { salonProfile?: {name?:string;manager?:string;phone?:string;address?:string;cardNumber?:string;accountName?:string;mapLink?:string}; customers: Customer[]; services: Service[]; appointments: Appointment[]; payments?: {id:number;appointment_id:number;amount:number;method:string;paid_at:string}[]; expenses?: Expense[]; expenseCategories?: {id:number;title:string}[] };
      if (!Array.isArray(data.customers) || !Array.isArray(data.services) || !Array.isArray(data.appointments)) throw new Error("ساختار فایل پشتیبان معتبر نیست.");
      showAlert("تأیید بازیابی", "اطلاعات فعلی با اطلاعات فایل پشتیبان جایگزین می‌شود. ادامه می‌دهید؟", [
        { text: "انصراف", style: "cancel" },
        { text: "بازیابی", style: "destructive", onPress: () => {
          try {
            db.withTransactionSync(() => {
              db.runSync("DELETE FROM payments");
              db.runSync("DELETE FROM expenses");
              db.runSync("DELETE FROM expense_categories");
              db.runSync("DELETE FROM appointments");
              db.runSync("DELETE FROM customers");
              db.runSync("DELETE FROM services");
              data.customers.forEach(c => db.runSync("INSERT INTO customers (id,name,phone,note) VALUES (?,?,?,?)", c.id,c.name,c.phone,c.note||""));
              const legacyServicePrices = new Map((data.services||[]).map(v=>[v.id,Number(v.price)||0]));
              data.services.forEach(v => db.runSync("INSERT INTO services (id,title,price,duration) VALUES (?,?,?,?)", v.id,v.title,0,v.duration));
              data.appointments.forEach(a => db.runSync("INSERT INTO appointments (id,customer_id,service_id,date,time,status,completed_at,price) VALUES (?,?,?,?,?,?,?,?)", a.id,a.customer_id,a.service_id,a.date,a.time,a.status||"ثبت‌شده",a.completed_at||"",Number(a.price ?? legacyServicePrices.get(a.service_id))||0));
              (data.payments||[]).forEach(p=>db.runSync("INSERT INTO payments (id,appointment_id,amount,method,paid_at) VALUES (?,?,?,?,?)",p.id,p.appointment_id,p.amount,p.method,p.paid_at));
              (data.expenseCategories||[]).forEach(c=>db.runSync("INSERT OR IGNORE INTO expense_categories (id,title) VALUES (?,?)",c.id,c.title));
              (data.expenses||[]).forEach(e=>db.runSync("INSERT INTO expenses (id,title,amount,date,note) VALUES (?,?,?,?,?)",e.id,e.title,e.amount,e.date,e.note||""));
              DEFAULT_EXPENSE_TITLES.forEach(title=>db.runSync("INSERT OR IGNORE INTO expense_categories (title) VALUES (?)",title));
            });
            if (data.salonProfile) {
              const profile=data.salonProfile;
              setSalonName(profile.name||""); setManagerName(profile.manager||""); setSalonPhone(profile.phone||""); setSalonAddress(profile.address||""); setSalonCardNumber(profile.cardNumber||""); setSalonMapLink(profile.mapLink||"");
              Promise.all([
                SecureStore.setItemAsync("salon_profile_name",profile.name||""), SecureStore.setItemAsync("salon_profile_manager",profile.manager||""), SecureStore.setItemAsync("salon_profile_phone",profile.phone||""), SecureStore.setItemAsync("salon_profile_address",profile.address||""), SecureStore.setItemAsync("salon_profile_card_number",profile.cardNumber||""), SecureStore.setItemAsync("salon_profile_account_name",profile.accountName||""), SecureStore.setItemAsync("salon_profile_map_link",profile.mapLink||"")
              ]).catch(e=>showAlert("هشدار", "اطلاعات سالن بازیابی شد اما ذخیره پروفایل کامل نشد: "+String(e)));
            }
            refresh();
            showAlert("بازیابی انجام شد", "اطلاعات پشتیبان با موفقیت بازیابی شد.");
          } catch (e) { showAlert("خطا در بازیابی", String(e)); }
        }}
      ]);
    } catch (e) { showAlert("خطا در بازیابی", e instanceof Error ? e.message : String(e)); }
  }

  const today = localISO(new Date());
  const trialExpired = trialClockInvalid || (trialStartedAt>0 && Date.now()-trialStartedAt>=TRIAL_LENGTH_MS);
  const todayAppointments = appointments.filter(a => a.date === today && a.status !== "لغو").sort((a,b)=>a.time.localeCompare(b.time));
  const todayTimeline = buildDayTimeline(todayAppointments,today,liveNow);
  const revenue = appointments.reduce((sum,a) => sum + (a.paid_total||0), 0);
  const expenseTotal=expenses.reduce((sum,e)=>sum+e.amount,0);
  const netBalance=revenue-expenseTotal;
  const monthKey=jalaliMonthKey(today);
  const monthlyRevenue=appointments.filter(a=>jalaliMonthKey(a.date)===monthKey).reduce((sum,a)=>sum+(a.paid_total||0),0);
  const monthlyExpenses=expenses.filter(e=>jalaliMonthKey(e.date)===monthKey).reduce((sum,e)=>sum+e.amount,0);
  const debtors = appointments.filter(a => a.status!=="لغو" && (a.price||0)>(a.paid_total||0));

  const backToPreviousTab=()=>{const previous=tabHistory.current.pop();if(previous){lastTab.current=previous;setTab(previous);}else if(tab!=="home"){lastTab.current="home";setTab("home");}};
  useEffect(()=>{
    if(lastTab.current!==tab){tabHistory.current.push(lastTab.current);lastTab.current=tab;}
  },[tab]);

  useEffect(()=>{
    const subscription=BackHandler.addEventListener("hardwareBackPress",()=>{
      if(modal){setModal(null);return true;}
      if(drawerOpen){setDrawerOpen(false);return true;}
      if(reminderSettingsOpen){setReminderSettingsOpen(false);return true;}
      if(smsTemplateOpen){setSmsTemplateOpen(false);return true;}
      if(smsConfirmAppointment){setSmsConfirmAppointment(null);return true;}
      if(tab!=="home"){backToPreviousTab();return true;}
      return false;
    });
    return ()=>subscription.remove();
  },[tab,modal,drawerOpen,reminderSettingsOpen,smsTemplateOpen,smsConfirmAppointment]);




  if (!ready || !fontsLoaded) return <SafeAreaView style={s.center}><Text style={s.brand}>در حال آماده‌سازی سالن...</Text></SafeAreaView>;
  if (trialExpired && !activated) return <SafeAreaView style={s.lockScreen}><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,width:"100%"}}><ScrollView contentContainerStyle={{flexGrow:1,justifyContent:"center",paddingVertical:24}} keyboardShouldPersistTaps="handled">
    <StatusBar barStyle="light-content" />
    <Image source={require("./assets/salon-icon.png")} style={s.lockLogo} resizeMode="contain" />
    <Text style={s.lockTitle}>فعال‌سازی مدیریت سالن</Text>
    <Text style={s.lockSub}>مهلت ۱۰ روزه استفاده رایگان به پایان رسیده است. برای ادامه، کد اختصاصی این گوشی را وارد کنید.</Text>
    <TextInput style={s.lockInput} value={activationPhone} onChangeText={setActivationPhone} placeholder="شماره تلفن مدیر" placeholderTextColor="#B9A9C9" keyboardType="phone-pad" />
    <TextInput style={[s.lockInput,{marginTop:12}]} value={activationCode} onChangeText={setActivationCode} placeholder="کد فعال‌سازی" placeholderTextColor="#B9A9C9" autoCapitalize="characters" />
    <TouchableOpacity style={s.primaryWide} onPress={async()=>{
      const normalized=activationPhone.replace(/[۰-۹]/g,d=>String("۰۱۲۳۴۵۶۷۸۹".indexOf(d))).replace(/[٠-٩]/g,d=>String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/[^0-9]/g,"");
      if(normalized.length<10) return showAlert("شماره نامعتبر","شماره تلفن مدیر را کامل وارد کنید.");
      if(!verifySalonLicense(activationCode,deviceId,activationPhone)) return showAlert("کد نامعتبر","این کد برای شناسه این گوشی و شماره مدیر صادر نشده است.");
      await Promise.all([SecureStore.setItemAsync("salon_activation_license",activationCode.trim()),SecureStore.setItemAsync("salon_profile_phone",activationPhone.trim()),SecureStore.setItemAsync("salon_license_phone",activationPhone.trim())]);
      setSalonPhone(activationPhone.trim());setActivated(true);showAlert("فعال‌سازی موفق","برنامه برای این گوشی و مدیر فعال شد.");
    }}><Text style={s.primaryText}>فعال‌سازی برنامه</Text></TouchableOpacity>
    <Text selectable style={s.lockProfileText}>شناسه دستگاه: {deviceId}</Text>
    <Text style={s.lockProfileText}>برای دریافت کد اختصاصی، شناسه دستگاه و شماره مدیر را به صادرکننده لایسنس بدهید.</Text>
  </ScrollView></KeyboardAvoidingView></SafeAreaView>;
  if (locked) return <SafeAreaView style={s.lockScreen}><StatusBar barStyle="light-content" backgroundColor="#180D24" /><KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,width:"100%"}}><ScrollView contentContainerStyle={s.lockScroll} keyboardShouldPersistTaps="handled"><View style={s.lockCard}>
    <Image source={require("./assets/salon-icon.png")} style={s.lockLogo} resizeMode="contain" />
    <Text style={s.lockTitle}>نوبتیک</Text>
    <Text style={s.lockBrandLine}>مدیریت هوشمند نوبت‌های سالن زیبایی</Text>
    <View style={s.lockDivider}/>
    <Text style={s.lockSub}>{hasPassword ? "برای ورود، رمز اصلی را وارد کنید" : "برای شروع، رمز اصلی خود را بسازید"}</Text>
    <TextInput style={s.lockInput} value={password} onChangeText={setPassword} placeholder="رمز اصلی" placeholderTextColor="#BFAFCB" secureTextEntry accessibilityLabel="رمز اصلی" returnKeyType="done" onSubmitEditing={unlock} />
    <TouchableOpacity style={[s.primaryWide,unlocking&&{opacity:0.72}]} onPress={unlock} disabled={unlocking} accessibilityRole="button"><Text style={s.primaryText}>{unlocking?"در حال بررسی رمز…":(hasPassword ? "ورود به برنامه" : "ثبت رمز و شروع")}</Text></TouchableOpacity>
    {hasPassword && <TouchableOpacity style={s.bioButton} onPress={biometric} accessibilityRole="button"><Text style={s.bioText}>◉   ورود با اثر انگشت</Text></TouchableOpacity>}
    <Text style={s.lockTagline}>زیبایی، برنامه‌ریزی دقیق‌تر...</Text>
  </View></ScrollView></KeyboardAvoidingView></SafeAreaView>;

  return <SafeAreaView style={s.safe}>
    <StatusBar barStyle="dark-content" backgroundColor={BG} />

    <View style={s.header}><TouchableOpacity style={s.menuButton} onPress={()=>setDrawerOpen(true)} accessibilityLabel="باز کردن منو"><MaterialIcons name="menu" size={25} color={PURPLE}/></TouchableOpacity><View style={s.headerHeading}><Text style={s.headerTitle}>نوبتیک</Text><Text style={s.headerSubtitle}>مدیریت هوشمند سالن زیبایی</Text></View><TouchableOpacity style={s.avatar} onPress={() => setTab("settings")} accessibilityLabel="تنظیمات سالن"><Image source={require("./assets/salon-icon.png")} style={s.headerLogo} resizeMode="contain" /></TouchableOpacity></View>
    <ScrollView contentContainerStyle={s.content}>
      {tab === "home" && <>
        <View style={[s.hero,s.heroCentered]}><Text style={s.heroSmall}>برنامه نوبت‌دهی و مدیریت سالن</Text><Text style={s.heroTitle}>نوبت‌های امروز</Text><Text style={s.heroDate}>{liveNow.toLocaleDateString("en-GB", { weekday:"long", year:"numeric", month:"long", day:"numeric" })}  •  {liveNow.toLocaleTimeString("fa-IR",{hour:"2-digit",minute:"2-digit",second:"2-digit"})}</Text><Text style={s.heroJalaliDate}>{liveNow.toLocaleDateString("fa-IR-u-ca-persian", { weekday:"long", year:"numeric", month:"long", day:"numeric" })}</Text></View>
        <View style={s.profileCard}>
          <Text style={s.profileTitle}>{salonName || "نام سالن ثبت نشده است"}</Text>
          {!!managerName && <Text style={s.profileLine}>مدیریت: {managerName}</Text>}
          {!!salonPhone && <Text style={s.profileLine}>تلفن: {salonPhone}</Text>}
          {!!salonAddress && <Text style={s.profileLine}>نشانی: {salonAddress}</Text>}
          {!managerName && !salonPhone && !salonAddress && <Text style={s.profileHint}>برای نمایش اطلاعات سالن، مشخصات را در بخش تنظیمات تکمیل کنید.</Text>}
        </View>
        <View style={s.stats}><Stat label="مشتریان" value={customers.length}/><Stat label="نوبت امروز" value={todayAppointments.length}/><Stat label="خدمات" value={services.length}/></View>
        <Section title="برنامه امروز سالن"><View style={s.scheduleCard}><View style={s.scheduleHeader}><Text style={s.scheduleCount}>{todayAppointments.length.toLocaleString("fa-IR")} مشتری نوبت‌دار</Text><Text style={s.scheduleCaption}>زمان‌بندی از ۰۷:۰۰ تا ۲۴:۰۰</Text></View>{todayTimeline.map((segment,index)=>segment.kind==="busy"&&segment.appointment?<TouchableOpacity key={"busy-"+segment.appointment.id+"-"+index} style={s.scheduleRow} onPress={()=>setTab("appointments")}><View style={[s.scheduleStatus,s.scheduleBusy]}><Text style={s.scheduleStatusText}>اشغال</Text></View><View style={s.scheduleTimes}><Text style={s.scheduleTime}>{segment.start} تا {segment.end}</Text><Text style={s.scheduleCustomer}>{segment.appointment.customer_name} • {segment.appointment.service_title}</Text></View></TouchableOpacity>:<TouchableOpacity key={"free-"+index} disabled={segment.kind==="past"} style={s.scheduleRow} onPress={()=>{setDate(today);setTime(segment.start);setModal("appointment");}}><View style={[s.scheduleStatus,segment.kind==="past"?s.schedulePast:s.scheduleFree]}><Text style={s.scheduleStatusText}>{segment.kind==="past"?"گذشته":"آزاد"}</Text></View><View style={s.scheduleTimes}><Text style={s.scheduleTime}>{segment.start} تا {segment.end}</Text><Text style={s.scheduleCustomer}>{segment.kind==="past"?"زمان سپری‌شده؛ امکان رزرو ندارد":"برای ثبت نوبت لمس کنید"}</Text></View></TouchableOpacity>)}<View style={s.scheduleLegend}><Text style={s.legendBusy}>● اشغال‌شده</Text><Text style={s.legendFree}>● زمان آزاد</Text></View></View></Section>
        <Section title="دسترسی سریع"><View style={s.quickGrid}><Quick title="ثبت مشتری" icon="＋" onPress={() => setModal("customer")}/><Quick title="ثبت نوبت" icon="◷" onPress={() => setModal("appointment")}/><Quick title="ثبت هزینه" icon="﷼" onPress={() => {setEditExpenseId(null);setExpenseTitle("");setExpenseAmount("");setExpenseDate(jalaliToday());setExpenseNote("");setExpenseDropdownOpen(false);setModal("expense");}}/><Quick title="تعریف خدمت" icon="✧" onPress={() => setModal("service")}/><Quick title="گزارش‌ها" icon="▤" onPress={() => setTab("reports")}/></View></Section>
        <Section title="فهرست نوبت‌های امروز"><Text style={s.muted}>{todayAppointments.length ? "فهرست نوبت‌های امروز" : "هنوز نوبتی برای امروز ثبت نشده است."}</Text>{todayAppointments.map(a => <AppointmentCard key={a.id} item={a} onSms={() => sendReminder(a)} onPayment={()=>openPayment(a)} onEdit={()=>editAppointment(a)} onDelete={()=>deleteAppointment(a)}/>)}</Section>
      </>}
      {tab === "customers" && <Section title="مشتریان"><TouchableOpacity style={s.addButton} onPress={() => setModal("customer")}><Text style={s.addText}>＋ افزودن مشتری</Text></TouchableOpacity>{customers.map(c => <View style={s.listCard} key={c.id}><Text style={s.cardTitle}>{c.name}</Text><Text style={s.muted}>{c.phone}</Text>{!!c.note && <Text style={s.muted}>{c.note}</Text>}<View style={s.cardActions}><TouchableOpacity style={s.profileFileButton} onPress={()=>openCustomerFile(c)}><Text style={s.profileFileText}>پرونده تخصصی</Text></TouchableOpacity><TouchableOpacity style={s.editButton} onPress={()=>editCustomer(c)}><Text style={s.paymentText}>ویرایش</Text></TouchableOpacity><TouchableOpacity style={s.deleteButton} onPress={()=>deleteCustomer(c)}><Text style={s.deleteText}>حذف</Text></TouchableOpacity></View></View>)}{!customers.length && <Empty text="هنوز مشتری ثبت نشده است."/>}</Section>}
      {tab === "customerFiles" && <Section title="پرونده تخصصی مشتریان">
        {profileCustomerId===null ? <>
          <Text style={s.hint}>برای مشاهده سوابق خدمات و تصاویر قبل و بعد، یک مشتری را انتخاب کنید. این پرونده از نوبت‌دهی مستقل است.</Text>
          {customers.map(c=><TouchableOpacity key={c.id} style={s.listCard} onPress={()=>openCustomerFile(c)}><View style={s.cardRow}><Text style={s.timeTag}>مشاهده پرونده</Text><Text style={s.cardTitle}>{c.name}</Text></View><Text style={s.muted}>{c.phone||"شماره تماس ثبت نشده"}</Text></TouchableOpacity>)}
          {!customers.length&&<Empty text="ابتدا از بخش مشتریان، مشتری جدید ثبت کنید."/>}
        </> : <>
          {(()=>{const customer=customers.find(c=>c.id===profileCustomerId);return <>
            <TouchableOpacity style={s.fileBackButton} onPress={()=>setProfileCustomerId(null)}><Text style={s.profileFileText}>بازگشت به فهرست پرونده‌ها ←</Text></TouchableOpacity>
            <View style={s.fileProfileCard}><Text style={s.fileProfileTitle}>{customer?.name||"مشتری"}</Text><Text style={s.fileProfileLine}>{customer?.phone||"شماره تماس ثبت نشده"}</Text>{!!customer?.note&&<Text style={s.fileProfileLine}>{customer.note}</Text>}</View>
            <Text style={s.sectionTitle}>ثبت جلسه جدید</Text>
            <View style={s.listCard}><Field label="عنوان خدمت / جلسه" value={newSessionTitle} onChange={setNewSessionTitle} placeholder="مثلاً رنگ مو، پاکسازی پوست..."/><Field label="یادداشت تخصصی" value={newSessionNotes} onChange={setNewSessionNotes} placeholder="توضیحات، مواد مصرفی، نتیجه یا توصیه‌ها"/><TouchableOpacity style={s.saveProfileButton} onPress={createCustomerSession}><Text style={s.primaryText}>＋ ایجاد جلسه در پرونده</Text></TouchableOpacity></View>
            <Text style={s.sectionTitle}>سوابق خدمات و تصاویر ({profileSessions.length} جلسه)</Text>
            {profileSessions.map(session=>{const photos=profilePhotos.filter(p=>p.session_id===session.id);const before=photos.filter(p=>p.photo_type==="before");const after=photos.filter(p=>p.photo_type==="after");return <View key={session.id} style={s.fileSessionCard}>
              <View style={s.cardRow}><Text style={s.timeTag}>{jalaliDate(session.session_date)}</Text><Text style={s.cardTitle}>{session.service_title||"جلسه تخصصی"}</Text></View>
              {!!session.notes&&<Text style={s.muted}>{session.notes}</Text>}
              <View style={s.filePhotoActions}><TouchableOpacity style={s.fileBeforeButton} onPress={()=>captureCustomerPhoto(session.id,"before")}><MaterialIcons name="photo-camera" size={18} color="#6B3FA0"/><Text style={s.fileBeforeText}>عکس قبل با دوربین</Text></TouchableOpacity><TouchableOpacity style={s.fileAfterButton} onPress={()=>captureCustomerPhoto(session.id,"after")}><MaterialIcons name="photo-camera" size={18} color="#287A55"/><Text style={s.fileAfterText}>عکس بعد با دوربین</Text></TouchableOpacity></View>
              {!!before.length&&<><Text style={s.filePhotoLabel}>تصاویر قبل از خدمت</Text><View style={s.filePhotoGrid}>{before.map(photo=><View key={photo.id} style={s.filePhotoItem}><Image source={{uri:photo.uri}} style={s.filePhotoImage}/><TouchableOpacity onPress={()=>deleteCustomerPhoto(photo)} style={s.filePhotoDelete}><MaterialIcons name="delete-outline" size={18} color="#B45353"/></TouchableOpacity></View>)}</View></>}
              {!!after.length&&<><Text style={s.filePhotoLabel}>تصاویر بعد از خدمت</Text><View style={s.filePhotoGrid}>{after.map(photo=><View key={photo.id} style={s.filePhotoItem}><Image source={{uri:photo.uri}} style={s.filePhotoImage}/><TouchableOpacity onPress={()=>deleteCustomerPhoto(photo)} style={s.filePhotoDelete}><MaterialIcons name="delete-outline" size={18} color="#B45353"/></TouchableOpacity></View>)}</View></>}
              {!photos.length&&<Text style={s.hint}>هنوز تصویری برای این جلسه ثبت نشده است.</Text>}
            </View>;})}
            {!profileSessions.length&&<Empty text="برای شروع، اولین جلسه تخصصی مشتری را ثبت کنید."/>}
            <Text style={s.sectionTitle}>سوابق نوبت‌های مشتری</Text>
            {appointments.filter(a=>a.customer_id===profileCustomerId).map(a=><View key={a.id} style={s.listCard}><Text style={s.cardTitle}>{a.service_title}</Text><Text style={s.muted}>{jalaliDate(a.date)} • {a.time} • {a.status}</Text></View>)}
          </>;})()}
        </>}
      </Section>}
      {tab === "services" && <Section title="خدمات سالن"><TouchableOpacity style={s.addButton} onPress={() => setModal("service")}><Text style={s.addText}>＋ افزودن خدمت</Text></TouchableOpacity>{services.map(v => <View style={s.listCard} key={v.id}><Text style={s.cardTitle}>{v.title}</Text><Text style={s.muted}>{v.duration} دقیقه</Text><View style={s.cardActions}><TouchableOpacity style={s.editButton} onPress={()=>editService(v)}><Text style={s.paymentText}>ویرایش</Text></TouchableOpacity><TouchableOpacity style={s.deleteButton} onPress={()=>deleteService(v)}><Text style={s.deleteText}>حذف</Text></TouchableOpacity></View></View>)}{!services.length && <Empty text="خدمتی ثبت نشده است."/>}</Section>}
      {tab === "appointments" && <Section title="مدیریت نوبت‌ها"><TouchableOpacity style={s.addButton} onPress={() => setModal("appointment")}><Text style={s.addText}>＋ ثبت نوبت جدید</Text></TouchableOpacity>{appointments.map(a => <AppointmentCard key={a.id} item={a} onSms={() => sendReminder(a)} onPayment={()=>openPayment(a)} onEdit={()=>editAppointment(a)} onDelete={()=>deleteAppointment(a)}/>)} {!appointments.length && <Empty text="هنوز نوبتی ثبت نشده است."/>}</Section>}
      {tab === "finance" && <Section title="امور مالی سالن">
        <View style={s.financeHero}><Text style={s.financeCaption}>مانده کل صندوق</Text><Text style={[s.financeBalance,{color:netBalance>=0?"#D8F5E2":"#FFD7D7"}]}>{money(netBalance)}</Text><Text style={s.financeCaption}>درآمد منهای تمام هزینه‌های ثبت‌شده</Text></View>
        <View style={s.financeStats}><View style={s.financeStat}><Text style={s.financeStatLabel}>مجموع دریافتی</Text><Text style={s.financeIncome}>{money(revenue)}</Text></View><View style={s.financeStat}><Text style={s.financeStatLabel}>مجموع هزینه‌ها</Text><Text style={s.financeExpense}>{money(expenseTotal)}</Text></View></View>
        <View style={s.reportCard}><Text style={s.cardTitle}>خلاصه ماه جاری ({jalaliDate(today,{month:"long",year:"numeric"})})</Text><Text style={s.muted}>دریافتی این ماه: {money(monthlyRevenue)}</Text><Text style={s.muted}>هزینه این ماه: {money(monthlyExpenses)}</Text><Text style={s.reportValue}>مانده ماه: {money(monthlyRevenue-monthlyExpenses)}</Text></View>
        <TouchableOpacity style={s.addButton} onPress={()=>{setEditExpenseId(null);setExpenseTitle("");setExpenseAmount("");setExpenseDate(jalaliToday());setExpenseNote("");setExpenseDropdownOpen(false);setModal("expense");}}><Text style={s.addText}>＋ ثبت هزینه جدید</Text></TouchableOpacity>
        <Text style={s.sectionTitle}>فهرست هزینه‌ها</Text>
        {expenses.map(e=><View key={e.id} style={s.listCard}><View style={s.cardRow}><Text style={s.cardTitle}>{e.title}</Text><Text style={s.timeTag}>{jalaliDate(e.date)}</Text></View><Text style={s.debtText}>{money(e.amount)}</Text>{!!e.note&&<Text style={s.muted}>{e.note}</Text>}<View style={s.cardActions}><TouchableOpacity style={s.editButton} onPress={()=>editExpense(e)}><Text style={s.paymentText}>ویرایش</Text></TouchableOpacity><TouchableOpacity style={s.deleteButton} onPress={()=>deleteExpense(e)}><Text style={s.deleteText}>حذف</Text></TouchableOpacity></View></View>)}
        {!expenses.length&&<Empty text="هنوز هزینه‌ای ثبت نشده است."/>}
      </Section>}
      {tab === "reports" && <Section title="گزارش‌های سالن"><View style={s.cardActions}><TouchableOpacity style={s.exportButton} onPress={()=>exportReports("html")}><Text style={s.exportText}>خروجی HTML</Text></TouchableOpacity><TouchableOpacity style={s.exportButton} onPress={()=>exportReports("excel")}><Text style={s.exportText}>خروجی Excel</Text></TouchableOpacity></View><View style={s.reportCard}><Text style={s.muted}>تعداد کل مشتریان</Text><Text style={s.reportValue}>{customers.length}</Text></View><View style={s.reportCard}><Text style={s.muted}>تعداد کل نوبت‌ها</Text><Text style={s.reportValue}>{appointments.length}</Text></View><View style={s.reportCard}><Text style={s.muted}>تعداد بدهکاران</Text><Text style={s.reportValue}>{debtors.length}</Text></View><View style={s.reportCard}><Text style={s.muted}>جمع مانده بدهی مشتریان</Text><Text style={s.reportValue}>{money(debtors.reduce((sum,a)=>sum+Math.max(0,(a.price||0)-(a.paid_total||0)),0))}</Text></View><View style={s.reportCard}><Text style={s.muted}>جمع دریافتی واقعی</Text><Text style={s.reportValue}>{money(revenue)}</Text></View><Text style={s.hint}>فهرست بدهکاران؛ با ثبت دریافت بعدی، مانده به‌صورت خودکار محاسبه می‌شود.</Text>{debtors.map(a=><View key={a.id} style={s.listCard}><Text style={s.cardTitle}>{a.customer_name}</Text><Text style={s.muted}>{a.service_title} • مبلغ خدمت: {money(a.price||0)}</Text><Text style={s.debtText}>مانده بدهی: {money(Math.max(0,(a.price||0)-(a.paid_total||0)))}</Text><TouchableOpacity style={s.smsButton} onPress={()=>openPayment(a)}><Text style={s.smsText}>ثبت دریافت وجه</Text></TouchableOpacity></View>)}{!debtors.length&&<Empty text="در حال حاضر مشتری بدهکار وجود ندارد."/>}</Section>}
      {tab === "about" && <Section title="درباره ما"><View style={s.aboutHero}><Image source={require("./assets/salon-icon.png")} style={s.aboutLogo} resizeMode="contain"/><Text style={s.aboutTitle}>مدیریت سالن زیبایی</Text><Text style={s.aboutSubtitle}>همراه هوشمند مدیریت سالن شما</Text><Text style={s.aboutVersion}>نسخه ۱.۰.۰</Text></View><View style={s.aboutCard}><Text style={s.aboutSectionTitle}>معرفی برنامه</Text><Text style={s.aboutBody}>مدیریت سالن زیبایی، ابزاری برای سامان‌دهی نوبت‌ها، مشتریان، خدمات و امور مالی سالن است. با این برنامه می‌توانید زمان‌بندی روزانه را مدیریت کنید، پیامک یادآوری نوبت بفرستید، دریافتی‌ها و بدهی مشتریان را ثبت کنید و گزارش‌های خود را در هر زمان در دسترس داشته باشید.</Text></View><View style={s.aboutCard}><Text style={s.aboutSectionTitle}>اطلاعات سازنده</Text><View style={s.aboutRow}><Text style={s.aboutLabel}>شرکت سازنده</Text><Text style={s.aboutValue}>ترنج رایانه اسپادانا</Text></View><View style={s.aboutRow}><Text style={s.aboutLabel}>توسعه‌دهنده</Text><Text style={s.aboutValue}>کسری یاراحمدی</Text></View><View style={s.aboutRow}><Text style={s.aboutLabel}>تلفن تماس</Text><Text style={s.aboutValue}>۰۹۲۰۲۲۰۹۱۹۰</Text></View><View style={s.aboutRow}><Text style={s.aboutLabel}>نوع برنامه</Text><Text style={s.aboutValue}>مدیریت و نوبت‌دهی سالن زیبایی</Text></View><View style={s.aboutRow}><Text style={s.aboutLabel}>ذخیره اطلاعات</Text><Text style={s.aboutValue}>آفلاین روی دستگاه شما</Text></View></View><Text style={s.aboutFooter}>با ما زیباتر و منظم‌تر بدرخشید ✦</Text></Section>}
      {tab === "settings" && <Section title="تنظیمات و امنیت">
        <View style={s.listCard}>
          <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between"}}>
            <Text style={s.cardTitle}>یادآور هوشمند نوبت</Text>
            <Switch value={remindersEnabled} onValueChange={updateReminderPreference} trackColor={{false:"#D8D0DE",true:"#B99AD4"}} thumbColor={remindersEnabled?PURPLE:"#F5F2F7"}/>
          </View>
          <Text style={s.muted}>یادآوری با اعلان گوشی در زمان‌های انتخابی شما.</Text>
          <View style={s.cardActions}><TouchableOpacity style={s.editButton} onPress={()=>setReminderSettingsOpen(true)}><Text style={s.paymentText}>تنظیم زمان‌های یادآوری</Text></TouchableOpacity><TouchableOpacity style={s.editButton} onPress={()=>{setSmsTemplateDraft(smsTemplate);setSmsTemplateOpen(true);}}><Text style={s.paymentText}>ویرایش متن پیامک</Text></TouchableOpacity></View>
          <Text style={s.hint}>زمان‌های فعال: {reminderOffsets.map(v=>v===1440?"۲۴ ساعت":v===120?"۲ ساعت":"۳۰ دقیقه").join("، ")||"هیچ‌کدام"}</Text>
          <Text style={s.hint}>با لمس اعلان، متن پیامک مشتری در برنامه پیامک آماده می‌شود؛ ارسال نهایی با تأیید شما انجام می‌شود. ارسال خودکار پیامک بدون لمس، به پنل پیامکی و اتصال سرور نیاز دارد.</Text>
        </View>
        <View style={s.listCard}>
          <Text style={s.cardTitle}>مشخصات سالن</Text>
          <Text style={s.hint}>این اطلاعات در صفحه اصلی و بخش معرفی سالن نمایش داده می‌شوند.</Text>
          {(!salonName.trim() || profileEditing) ? <>
            <Field label="نام سالن" value={salonName} onChange={v=>{setSalonName(v);setProfileEditing(true);}} placeholder="نام سالن زیبایی"/>
            <Field label="نام مدیریت" value={managerName} onChange={setManagerName} placeholder="نام مدیر یا مدیریت"/>
            <Field label="شماره تلفن" value={salonPhone} onChange={setSalonPhone} placeholder="شماره تماس سالن" keyboard="phone-pad"/>
            <Field label="آدرس سالن" value={salonAddress} onChange={setSalonAddress} placeholder="نشانی کامل سالن"/>
            <Field label="نام صاحب حساب بانکی" value={salonAccountName} onChange={setSalonAccountName} placeholder="نام و نام خانوادگی صاحب حساب"/>
            <Field label="شماره کارت بانکی سالن (۱۶ رقم)" value={salonCardNumber} onChange={setSalonCardNumber} placeholder="شماره کارت جهت واریز هزینه خدمات" keyboard="numeric"/>
            {!!detectedBankInfo && <View style={{flexDirection:"row",alignItems:"center",alignSelf:"flex-end",gap:9,backgroundColor:"#F0EAF6",padding:10,borderRadius:12,marginTop:-5,marginBottom:10,borderWidth:1,borderColor:"#DCCCE9"}}><View style={{width:38,height:38,borderRadius:10,backgroundColor:"#FFF",alignItems:"center",justifyContent:"center",overflow:"hidden"}}><SvgXml xml={decodeURIComponent(detectedBankInfo.logo.split(",").slice(1).join(","))} width={32} height={32}/></View><Text style={{fontSize:12,fontWeight:"900",color:INK}}>{detectedBankInfo.name}</Text></View>}
            <Field label="لینک موقعیت مکانی سالن (Google Maps)" value={salonMapLink} onChange={setSalonMapLink} placeholder="لینک اشتراک‌گذاری موقعیت در نقشه"/>
            <Text style={s.hint}>برای ثبت لوکیشن، در Google Maps محل سالن را انتخاب کنید، گزینه اشتراک‌گذاری را بزنید و لینک را اینجا وارد کنید.</Text>
            <TouchableOpacity style={s.saveProfileButton} onPress={saveSalonProfile}><Text style={s.primaryText}>ثبت مشخصات سالن</Text></TouchableOpacity>
          </> : <>
            <Text style={s.profileTitle}>{salonName}</Text>
            {!!managerName && <Text style={s.profileLine}>مدیریت: {managerName}</Text>}
            {!!salonPhone && <Text style={s.profileLine}>تلفن: {salonPhone}</Text>}
            {!!salonAddress && <Text style={s.profileLine}>آدرس: {salonAddress}</Text>}
            {!!salonCardNumber && <Text style={s.profileLine}>شماره کارت: {salonCardNumber}</Text>}
            {!!detectedBankInfo && <View style={{flexDirection:"row",alignItems:"center",alignSelf:"flex-end",gap:9,backgroundColor:"#F0EAF6",padding:9,borderRadius:12,marginTop:5,marginBottom:8}}><SvgXml xml={decodeURIComponent(detectedBankInfo.logo.split(",").slice(1).join(","))} width={30} height={30}/><Text style={{fontSize:12,fontWeight:"900",color:INK}}>{detectedBankInfo.name}</Text></View>}
            {!!salonAccountName && <Text style={s.profileLine}>صاحب حساب: {salonAccountName}</Text>}
            {!!salonMapLink && <Text style={s.profileLine}>لوکیشن: {salonMapLink}</Text>}
            <View style={s.cardActions}>
              <TouchableOpacity style={s.editButton} onPress={()=>setProfileEditing(true)}><Text style={s.paymentText}>ویرایش مشخصات</Text></TouchableOpacity>
              <TouchableOpacity style={s.deleteButton} onPress={deleteSalonProfile}><Text style={s.deleteText}>حذف مشخصات سالن</Text></TouchableOpacity>
            </View>
          </>}
          {!!salonName.trim() && <View style={{flexDirection:"row",gap:10,marginTop:12}}><TouchableOpacity style={[s.saveProfileButton,{flex:1,marginTop:0,backgroundColor:"#315C91"}]} onPress={()=>setSalonInfoShareType("card")}><Text style={s.primaryText}>ارسال شماره کارت</Text></TouchableOpacity><TouchableOpacity style={[s.saveProfileButton,{flex:1,marginTop:0,backgroundColor:"#27836B"}]} onPress={()=>setSalonInfoShareType("location")}><Text style={s.primaryText}>ارسال آدرس و لوکیشن</Text></TouchableOpacity></View>}
        </View>
        <View style={s.listCard}><Text style={s.cardTitle}>ذخیره‌سازی آفلاین</Text><Text style={s.muted}>اطلاعات مشتریان، خدمات و نوبت‌ها روی همین گوشی نگهداری می‌شود.</Text></View><TouchableOpacity style={s.listCard} onPress={()=>setTab("about")}><Text style={s.cardTitle}>درباره ما</Text><Text style={s.muted}>معرفی برنامه، شرکت سازنده و اطلاعات نسخه</Text></TouchableOpacity><TouchableOpacity style={s.listCard} onPress={backup} disabled={backupBusy}><Text style={s.cardTitle}>{backupBusy?"در حال تهیه پشتیبان...":"پشتیبان‌گیری ساده"}</Text><Text style={s.muted}>{backupBusy?"لطفاً تا پایان ذخیره فایل برنامه را نبندید.":"ذخیره مستقیم فایل پشتیبان در حافظه داخلی گوشی؛ بدون ارسال و بدون رمزنگاری"}</Text></TouchableOpacity><TouchableOpacity style={s.listCard} onPress={restoreBackup}><Text style={s.cardTitle}>بازیابی پشتیبان</Text><Text style={s.muted}>انتخاب فایل پشتیبان؛ اطلاعات فعلی پس از تأیید جایگزین می‌شود</Text></TouchableOpacity><TouchableOpacity style={s.listCard} onPress={() => { setLocked(true); setTab("home"); }}><Text style={s.cardTitle}>قفل کردن برنامه</Text><Text style={s.muted}>برای خروج امن از محیط مدیریت</Text></TouchableOpacity><Text style={s.hint}>برای امنیت بیشتر، در شروع برنامه احراز هویت اثر انگشت فعال می‌شود و رمز اصلی نیز به‌عنوان راه جایگزین در دسترس است.</Text></Section>}
    </ScrollView>
    <View style={s.navOuter}><View style={s.navFloating}><TouchableOpacity style={s.navItem} onPress={()=>setTab("home")} accessibilityRole="button"><MaterialIcons name="home-filled" size={23} color={tab==="home"?PURPLE:"#A89CB2"}/><Text style={[s.navLabel,tab==="home"&&s.navActive]}>خانه</Text></TouchableOpacity><TouchableOpacity style={s.navItem} onPress={()=>setTab("appointments")} accessibilityRole="button"><MaterialIcons name="event-note" size={22} color={tab==="appointments"?PURPLE:"#A89CB2"}/><Text style={[s.navLabel,tab==="appointments"&&s.navActive]}>نوبت‌ها</Text></TouchableOpacity><TouchableOpacity style={s.navAdd} onPress={()=>{setEditAppointmentId(null);setCustomerId("");setServiceId("");setDate(localISO(new Date()));setTime("");setModal("appointment");}} accessibilityRole="button"><MaterialIcons name="add" size={27} color="#FFFFFF"/><Text style={s.navAddLabel}>ثبت نوبت</Text></TouchableOpacity><TouchableOpacity style={s.navItem} onPress={()=>setTab("customers")} accessibilityRole="button"><MaterialIcons name="groups" size={23} color={tab==="customers"?PURPLE:"#A89CB2"}/><Text style={[s.navLabel,tab==="customers"&&s.navActive]}>مشتریان</Text></TouchableOpacity><TouchableOpacity style={s.navItem} onPress={()=>setTab("settings")} accessibilityRole="button"><MaterialIcons name="settings" size={22} color={tab==="settings"?PURPLE:"#A89CB2"}/><Text style={[s.navLabel,tab==="settings"&&s.navActive]}>پروفایل</Text></TouchableOpacity></View></View>

    {drawerOpen && <View style={s.drawerLayer}><TouchableOpacity style={s.drawerScrim} activeOpacity={1} onPress={()=>setDrawerOpen(false)}/><View style={s.drawerPanel}><View style={s.drawerBrand}><Image source={require("./assets/salon-icon.png")} style={s.drawerLogo} resizeMode="contain"/><Text style={s.drawerTitle}>نوبتیک</Text><Text style={s.drawerSalon}>{salonName||"نام سالن ثبت نشده است"}</Text><Text style={s.drawerCaption}>مدیریت حرفه‌ای سالن زیبایی</Text></View><Text style={s.drawerGroupLabel}>مدیریت سالن</Text>{([{key:"appointments",icon:"event-note",label:"مدیریت نوبت‌ها"},{key:"customers",icon:"groups",label:"مشتریان"},{key:"customerFiles",icon:"folder-shared",label:"پرونده تخصصی مشتریان"},{key:"services",icon:"content-cut",label:"خدمات سالن"}] as const).map(item=><TouchableOpacity key={item.key} style={s.drawerItem} onPress={()=>{if(item.key==="customerFiles")setProfileCustomerId(null);setTab(item.key);setDrawerOpen(false);}}><MaterialIcons name={item.icon as any} size={22} color={PURPLE}/><Text style={s.drawerItemText}>{item.label}</Text></TouchableOpacity>)}<Text style={s.drawerGroupLabel}>گزارش و تنظیمات</Text>{([{key:"finance",icon:"account-balance-wallet",label:"امور مالی"},{key:"reports",icon:"assessment",label:"گزارش‌ها"},{key:"about",icon:"info-outline",label:"درباره نوبتیک"},{key:"settings",icon:"settings",label:"تنظیمات و امنیت"}] as const).map(item=><TouchableOpacity key={item.key} style={s.drawerItem} onPress={()=>{setTab(item.key);setDrawerOpen(false);}}><MaterialIcons name={item.icon as any} size={22} color={PURPLE}/><Text style={s.drawerItemText}>{item.label}</Text></TouchableOpacity>)}<TouchableOpacity style={s.drawerItem} onPress={()=>{setEditExpenseId(null);setExpenseTitle("");setExpenseAmount("");setExpenseDate(jalaliToday());setExpenseNote("");setExpenseDropdownOpen(false);setModal("expense");setDrawerOpen(false);}}><MaterialIcons name="add-circle-outline" size={22} color={PURPLE}/><Text style={s.drawerItemText}>ثبت هزینه جدید</Text></TouchableOpacity><View style={s.drawerFoot}><Text style={s.drawerFootText}>اطلاعات شما به‌صورت آفلاین روی دستگاه نگهداری می‌شود.</Text></View></View></View>}
    <Modal visible={!!modal} transparent animationType="slide" onRequestClose={() => setModal(null)}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={0} style={s.modalShade}>
        <View style={[s.modalBox,{flexShrink:1,maxHeight:"85%"}]}><Text style={s.modalTitle}>{modal==="customer" ? (editCustomerId!==null?"ویرایش مشخصات مشتری":"ثبت مشتری جدید") : modal==="service" ? (editServiceId!==null?"ویرایش خدمت":"تعریف نوع خدمات جدید") : modal==="payment" ? "اتمام کار و ثبت دریافتی" : modal==="expense" ? (editExpenseId!==null?"ویرایش هزینه":"ثبت هزینه جدید") : editAppointmentId!==null ? "ویرایش نوبت" : "ثبت نوبت جدید"}</Text>
          <ScrollView style={{flexShrink:1}} contentContainerStyle={{paddingBottom:20}} keyboardShouldPersistTaps="handled">
            {modal==="customer" && <><Field label="نام مشتری" value={name} onChange={setName} placeholder="نام و نام خانوادگی"/><Field label="شماره موبایل" value={phone} onChange={setPhone} placeholder="09xxxxxxxxx" keyboard="phone-pad"/><Field label="یادداشت (اختیاری)" value={note} onChange={setNote} placeholder="توضیحات"/></>}
            {modal==="service" && <><Field label="نام نوع خدمات" value={serviceTitle} onChange={setServiceTitle} placeholder="مثلاً کوتاهی مو"/><Field label="مدت زمان (دقیقه)" value={duration} onChange={setDuration} placeholder="۶۰" keyboard="numeric"/></>}
            {modal==="expense" && <>
              <Text style={s.fieldLabel}>عنوان هزینه</Text>
              <TextInput style={s.input} value={expenseTitle} onChangeText={v=>{setExpenseTitle(v);setExpenseDropdownOpen(true);}} onFocus={()=>setExpenseDropdownOpen(true)} placeholder="مثلاً اجاره سالن" placeholderTextColor="#A79BAF"/>
              {expenseDropdownOpen && <View style={s.dropdownList}>{expenseCategories.filter(v=>!expenseTitle.trim()||v.toLocaleLowerCase().includes(expenseTitle.trim().toLocaleLowerCase())).slice(0,12).map(v=><TouchableOpacity key={v} style={s.dropdownOption} onPress={()=>{setExpenseTitle(v);setExpenseDropdownOpen(false);}}><Text style={s.dropdownOptionText}>{v}</Text></TouchableOpacity>)}{expenseTitle.trim()&&!expenseCategories.some(v=>v.toLocaleLowerCase()===expenseTitle.trim().toLocaleLowerCase())&&<TouchableOpacity style={s.dropdownAdd} onPress={()=>setExpenseDropdownOpen(false)}><Text style={s.dropdownAddText}>＋ ذخیره عنوان جدید «{expenseTitle.trim()}»</Text></TouchableOpacity>}</View>}
              <Field label="مبلغ هزینه (تومان)" value={expenseAmount} onChange={v=>setExpenseAmount(formatAmountInput(v))} placeholder="مثلاً ۲,۵۰۰,۰۰۰" keyboard="decimal-pad"/>
              <Field label="تاریخ ثبت (شمسی)" value={expenseDate} onChange={setExpenseDate} placeholder="۱۴۰۵/۰۹/۲۱"/>
              <Text style={s.dateHint}>تاریخ انتخاب‌شده: {jalaliToGregorianISO(expenseDate) ? jalaliDate(jalaliToGregorianISO(expenseDate)!) : "تاریخ شمسی نامعتبر است؛ نمونه: ۱۴۰۵/۰۹/۲۱"}</Text>
              <Field label="توضیحات (اختیاری)" value={expenseNote} onChange={setExpenseNote} placeholder="توضیحات هزینه"/>
            </>}
            {modal==="payment" && paymentAppointment && <><Text style={s.cardTitle}>{paymentAppointment.customer_name} • {paymentAppointment.service_title}</Text><Field label="هزینه نهایی خدمات (تومان)" value={serviceCost} onChange={v=>setServiceCost(formatAmountInput(v))} placeholder="مثلاً ۲,۵۰۰,۰۰۰" keyboard="decimal-pad"/><Text style={s.muted}>دریافتی‌های قبلی: {money(paymentAppointment.paid_total||0)} • مانده پیش از دریافت جدید: {money(Math.max(0,(parseAmount(serviceCost)||0)-(paymentAppointment.paid_total||0)))}</Text>{paymentHistory.length>0&&<><Text style={s.fieldLabel}>سوابق دریافتی؛ برای اصلاح هر مورد انتخاب کنید</Text>{paymentHistory.map(p=><View key={p.id} style={[s.listCard,{marginBottom:7,borderWidth:editPaymentId===p.id?1:0,borderColor:PURPLE}]}><View style={s.cardRow}><Text style={s.cardTitle}>{money(p.amount)}</Text><Text style={s.timeTag}>{p.method}</Text></View><Text style={s.muted}>{new Date(p.paid_at).toLocaleString("fa-IR")}</Text><TouchableOpacity style={s.editButton} onPress={()=>{setEditPaymentId(p.id);setPaymentAmount(formatAmountInput(String(p.amount)));setPaymentMethod(p.method);}}><Text style={s.paymentText}>{editPaymentId===p.id?"در حال ویرایش":"ویرایش این دریافت"}</Text></TouchableOpacity></View>)}</>}{editPaymentId!==null&&<TouchableOpacity style={s.cancelButton} onPress={()=>{setEditPaymentId(null);setPaymentAmount("0");setPaymentMethod("نقدی");}}><Text style={s.cancelText}>لغو ویرایش دریافت</Text></TouchableOpacity>}<Text style={s.fieldLabel}>زمان اتمام کار</Text>
              <View style={s.timePickerRow}>
                <View style={s.timePickerUnit}>
                  <TouchableOpacity style={s.timeStep} onPress={()=>setCompletedMinute(v=>String((Number(v)+5)%60).padStart(2,"0"))}><Text style={s.timeStepText}>＋</Text></TouchableOpacity>
                  <Text style={s.timePickerValue}>{completedMinute}</Text>
                  <TouchableOpacity style={s.timeStep} onPress={()=>setCompletedMinute(v=>String((Number(v)+55)%60).padStart(2,"0"))}><Text style={s.timeStepText}>－</Text></TouchableOpacity>
                  <Text style={s.timePickerLabel}>دقیقه</Text>
                </View>
                <Text style={s.timeColon}>:</Text>
                <View style={s.timePickerUnit}>
                  <TouchableOpacity style={s.timeStep} onPress={()=>setCompletedHour(v=>String((Number(v)+1)%24).padStart(2,"0"))}><Text style={s.timeStepText}>＋</Text></TouchableOpacity>
                  <Text style={s.timePickerValue}>{completedHour}</Text>
                  <TouchableOpacity style={s.timeStep} onPress={()=>setCompletedHour(v=>String((Number(v)+23)%24).padStart(2,"0"))}><Text style={s.timeStepText}>－</Text></TouchableOpacity>
                  <Text style={s.timePickerLabel}>ساعت</Text>
                </View>
              </View><Field label={editPaymentId!==null?"اصلاح مبلغ دریافتی (تومان)":"مبلغ دریافتی جدید (تومان)"} value={paymentAmount} onChange={v=>setPaymentAmount(formatAmountInput(v))} placeholder="۰" keyboard="decimal-pad"/><Text style={s.fieldLabel}>روش پرداخت</Text><View style={s.chips}>{["نقدی","انتقال همراه‌بانک","کارت‌خوان","واریز کارت‌به‌کارت","سایر"].map(m=><TouchableOpacity key={m} style={[s.chip,paymentMethod===m&&s.chipOn]} onPress={()=>setPaymentMethod(m)}><Text style={s.chipText}>{m}</Text></TouchableOpacity>)}</View><Text style={s.hint}>اگر مشتری پرداخت نکرد، مبلغ را صفر بگذارید. بعداً می‌توانید دریافت جدید ثبت کنید.</Text></>}
            {modal==="appointment" && <>
              <Text style={s.fieldLabel}>نام مشتری</Text>
              <TextInput style={s.input} value={appointmentCustomerQuery} onChangeText={v=>{setAppointmentCustomerQuery(v);setCustomerId("");}} placeholder="ابتدای نام مشتری را وارد کنید..." placeholderTextColor="#A79BAF" />
              {!!appointmentCustomerQuery.trim() && !customerId && <View style={s.dropdownList}>{customers.filter(c=>c.name.toLocaleLowerCase().startsWith(appointmentCustomerQuery.trim().toLocaleLowerCase())).slice(0,6).map(c=><TouchableOpacity key={c.id} style={s.dropdownOption} onPress={()=>{setCustomerId(String(c.id));setAppointmentCustomerQuery(c.name);}}><Text style={s.dropdownOptionText}>{c.name}{c.phone ? " • "+c.phone : ""}</Text></TouchableOpacity>)}{!customers.some(c=>c.name.toLocaleLowerCase().startsWith(appointmentCustomerQuery.trim().toLocaleLowerCase())) && <TouchableOpacity style={s.dropdownAdd} onPress={()=>{setName(appointmentCustomerQuery.trim());setPhone("");setNote("");setReturnToAppointment(true);setModal("customer");}}><Text style={s.dropdownAddText}>＋ ثبت «{appointmentCustomerQuery.trim()}» به‌عنوان مشتری جدید</Text></TouchableOpacity>}</View>}
              {!!customerId && <Text style={s.dateHint}>مشتری انتخاب‌شده: {appointmentCustomerQuery}</Text>}
              {!!customerId && <View style={{flexDirection:"row",gap:9,marginTop:10,marginBottom:12}}><TouchableOpacity style={{flex:1,backgroundColor:"#27836B",padding:12,borderRadius:12,alignItems:"center"}} onPress={()=>{const selected=customers.find(c=>String(c.id)===customerId);if(selected)sendSalonInfoToCustomer(selected,"location");}}><Text style={{color:"#FFF",fontWeight:"900",fontSize:12}}>ارسال آدرس و لوکیشن</Text></TouchableOpacity><TouchableOpacity style={{flex:1,backgroundColor:"#315C91",padding:12,borderRadius:12,alignItems:"center"}} onPress={()=>{const selected=customers.find(c=>String(c.id)===customerId);if(selected)sendSalonInfoToCustomer(selected,"card");}}><Text style={{color:"#FFF",fontWeight:"900",fontSize:12}}>ارسال اطلاعات بانکی</Text></TouchableOpacity></View>}
              <Text style={s.fieldLabel}>نوع خدمات</Text>
              <TouchableOpacity style={s.dropdownButton} onPress={()=>setServiceDropdownOpen(v=>!v)}>
                <Text style={s.dropdownValue}>{services.find(v=>String(v.id)===serviceId)?.title || "انتخاب نوع خدمات"}</Text>
                <Text style={s.dropdownArrow}>{serviceDropdownOpen ? "⌃" : "⌄"}</Text>
              </TouchableOpacity>
              {serviceDropdownOpen && <View style={s.dropdownList}>{services.map(v=><TouchableOpacity key={v.id} style={[s.dropdownOption,serviceId===String(v.id)&&s.dropdownOptionOn]} onPress={()=>{setServiceId(String(v.id));setServiceDropdownOpen(false);}}><Text style={[s.dropdownOptionText,serviceId===String(v.id)&&s.dropdownOptionTextOn]}>{v.title}</Text></TouchableOpacity>)}
                <TouchableOpacity style={s.dropdownAdd} onPress={()=>{setServiceDropdownOpen(false);setModal("service");}}><Text style={s.dropdownAddText}>＋ افزودن نوع خدمات جدید</Text></TouchableOpacity>
              </View>}
              <View style={s.weekHeading}><Text style={s.fieldLabel}>انتخاب روز و تاریخ شمسی</Text><View style={s.weekNav}><TouchableOpacity style={s.weekArrow} onPress={()=>{setWeekOffset(v=>v-1);setTime("");}}><Text style={s.weekArrowText}>›</Text></TouchableOpacity><TouchableOpacity style={s.weekArrow} onPress={()=>{setWeekOffset(v=>v+1);setTime("");}}><Text style={s.weekArrowText}>‹</Text></TouchableOpacity></View></View>
              <Text style={s.selectedDate}>{weekdayFa(date)}، {jalaliDate(date)}</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.weekStrip}>
                {weekDates.map(day=><TouchableOpacity key={day} style={[s.dayCell,date===day&&s.dayCellOn]} onPress={()=>{setDate(day);setTime("");}}>
                  <Text style={[s.dayName,date===day&&s.dayTextOn]}>{weekdayFa(day)}</Text>
                  <Text style={[s.dayNumber,date===day&&s.dayTextOn]}>{jalaliDate(day,{day:"numeric"})}</Text>
                  <Text style={[s.dayMonth,date===day&&s.dayTextOn]}>{jalaliDate(day,{month:"long"})}</Text>
                </TouchableOpacity>)}
              </ScrollView>
              <View style={s.daySummary}><Text style={s.daySummaryTitle}>وضعیت نوبت‌های این روز</Text><Text style={s.daySummaryCount}>{appointments.filter(a=>a.date===date&&a.status!=="لغو").length.toLocaleString("fa-IR")} نوبت ثبت‌شده</Text></View>
              {buildDayTimeline(appointments.filter(a=>a.date===date),date,liveNow).map((seg,i)=><View key={"day-seg-"+i} style={s.daySegment}><View style={[s.daySegmentBadge,seg.kind==="busy"?s.scheduleBusy:seg.kind==="past"?s.schedulePast:s.scheduleFree]}><Text style={s.scheduleStatusText}>{seg.kind==="busy"?"اشغال":seg.kind==="past"?"گذشته":"آزاد"}</Text></View><View style={{flex:1,alignItems:"flex-end"}}><Text style={s.scheduleTime}>{seg.start} تا {seg.end}</Text><Text style={s.scheduleCustomer}>{seg.kind==="busy" ? (seg.appointment?.customer_name||"مشتری") : seg.kind==="past" ? "زمان سپری‌شده؛ امکان رزرو ندارد" : "بازه خالی برای رزرو"}</Text></View></View>)}
              <Text style={s.fieldLabel}>انتخاب ساعت شروع</Text>
              <View style={s.timeGrid}>{timeSlots.map(slot=>{
                const slotStart=toMinutes(slot); const selectedDuration=Math.max(30,services.find(v=>String(v.id)===serviceId)?.duration||60); const occupied=appointments.some(a=>a.date===date&&a.status!=="لغو"&&slotStart<toMinutes(a.time)+Math.max(30,a.duration||60)&&slotStart+selectedDuration>toMinutes(a.time)); const now=new Date(); const today=localISO(now); const past=date<today||(date===today&&slotStart<=now.getHours()*60+now.getMinutes());
                return <TouchableOpacity key={slot} disabled={occupied||past} style={[s.timeCell,time===slot&&s.timeCellOn,(occupied||past)&&s.timeCellBusy]} onPress={()=>setTime(slot)}>
                  <Text style={[s.timeText,time===slot&&s.timeTextOn,(occupied||past)&&s.timeTextBusy]}>{slot}</Text>
                </TouchableOpacity>;
              })}</View>
              <Text style={s.dateHint}>تاریخ انتخاب‌شده: {jalaliDate(date)} • {time?"ساعت "+time:"هنوز ساعتی انتخاب نشده"}</Text>
            </>}
          </ScrollView>
          <View style={s.modalActions}><TouchableOpacity style={s.cancelButton} onPress={() => setModal(null)}><Text style={s.cancelText}>انصراف</Text></TouchableOpacity><TouchableOpacity style={s.saveButton} onPress={modal==="customer" ? saveCustomer : modal==="service" ? saveService : modal==="payment" ? savePayment : modal==="expense" ? saveExpense : saveAppointment}><Text style={s.primaryText}>{modal==="payment" ? (editPaymentId!==null?"ذخیره اصلاح دریافت":"ثبت اتمام کار و دریافتی") : (editCustomerId!==null||editServiceId!==null||editAppointmentId!==null||editExpenseId!==null)?"ثبت تغییرات":"ذخیره"}</Text></TouchableOpacity></View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={!!smsConfirmAppointment} transparent animationType="fade" onRequestClose={()=>setSmsConfirmAppointment(null)}>
      <View style={{flex:1,backgroundColor:"rgba(25,15,35,0.58)",justifyContent:"center",padding:22}}><View style={{backgroundColor:"rgba(255,255,255,0.94)",borderRadius:28,padding:22,borderWidth:1,borderColor:"rgba(255,255,255,0.9)",shadowColor:"#281637",shadowOpacity:0.22,shadowRadius:24,elevation:16}}>
        <Text style={{fontSize:20,fontWeight:"900",color:INK,textAlign:"right",marginBottom:8}}>ارسال پیام تأیید نوبت؟</Text><Text style={{fontSize:13,color:MUTED,textAlign:"right",lineHeight:24}}>نوبت {smsConfirmAppointment?.customer_name||"مشتری"} در تاریخ {smsConfirmAppointment?jalaliDate(smsConfirmAppointment.date):""} ساعت {smsConfirmAppointment?.time||""} ثبت شد. مایلید پیامک تأیید برای مشتری ارسال شود؟</Text>
        <View style={{flexDirection:"row",gap:10,marginTop:20}}><TouchableOpacity style={{flex:1,padding:14,borderRadius:16,backgroundColor:"rgba(107,63,160,0.12)",alignItems:"center"}} onPress={()=>setSmsConfirmAppointment(null)}><Text style={{color:PURPLE,fontWeight:"900"}}>بعداً</Text></TouchableOpacity><TouchableOpacity style={{flex:1,padding:14,borderRadius:16,backgroundColor:PURPLE,alignItems:"center"}} onPress={()=>{const a=smsConfirmAppointment;setSmsConfirmAppointment(null);if(a)sendReminder(a);}}><Text style={{color:"#FFF",fontWeight:"900"}}>بله، ارسال پیامک</Text></TouchableOpacity></View>
      </View></View>
    </Modal>
    <Modal visible={salonInfoShareType!==null} transparent animationType="fade" onRequestClose={()=>setSalonInfoShareType(null)}>
      <View style={{flex:1,backgroundColor:"rgba(25,15,35,0.58)",justifyContent:"center",padding:22}}>
        <View style={{backgroundColor:"rgba(255,255,255,0.97)",borderRadius:26,padding:20,borderWidth:1,borderColor:"#FFFFFF",maxHeight:"78%"}}>
          <Text style={{fontSize:19,fontWeight:"900",color:INK,textAlign:"right",marginBottom:7}}>{salonInfoShareType==="card"?"ارسال شماره کارت برای مشتری":"ارسال آدرس و لوکیشن سالن"}</Text>
          <Text style={{fontSize:12,color:MUTED,textAlign:"right",lineHeight:22,marginBottom:12}}>مشتری موردنظر را انتخاب کنید. متن در برنامه پیامک باز می‌شود و ارسال نهایی با تأیید شما انجام خواهد شد.</Text>
          <ScrollView style={{maxHeight:360}} keyboardShouldPersistTaps="handled">
            {customers.filter(c=>!!c.phone?.trim()).map(customer=><TouchableOpacity key={customer.id} onPress={()=>sendSalonInfoToCustomer(customer)} style={{padding:14,borderRadius:14,backgroundColor:"#F4EFF8",marginBottom:8,borderWidth:1,borderColor:"#E6DCEC"}}>
              <Text style={{fontSize:14,fontWeight:"800",color:INK,textAlign:"right"}}>{customer.name}</Text>
              <Text style={{fontSize:12,color:MUTED,textAlign:"right",marginTop:3}}>{customer.phone}</Text>
            </TouchableOpacity>)}
            {!customers.some(c=>!!c.phone?.trim())&&<Text style={{fontSize:13,color:MUTED,textAlign:"center",padding:18}}>هنوز مشتری دارای شماره تماس ثبت نشده است.</Text>}
          </ScrollView>
          <TouchableOpacity onPress={()=>setSalonInfoShareType(null)} style={{marginTop:10,padding:14,borderRadius:14,backgroundColor:"rgba(107,63,160,0.12)",alignItems:"center"}}><Text style={{color:PURPLE,fontWeight:"900"}}>انصراف</Text></TouchableOpacity>
        </View>
      </View>
    </Modal>
    <Modal visible={smsTemplateOpen} transparent animationType="fade" onRequestClose={()=>setSmsTemplateOpen(false)}>
      <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":"height"} style={{flex:1,backgroundColor:"rgba(25,15,35,0.58)",justifyContent:"center",padding:18}}>
        <View style={{backgroundColor:"rgba(255,255,255,0.97)",borderRadius:26,padding:20,borderWidth:1,borderColor:"#FFFFFF",maxHeight:"88%"}}>
          <Text style={{fontSize:19,fontWeight:"900",color:INK,textAlign:"right",marginBottom:8}}>ویرایش متن پیامک</Text>
          <Text style={{fontSize:12,color:MUTED,textAlign:"right",lineHeight:22,marginBottom:10}}>متن دلخواه خود را بنویسید. عبارت‌های زیر هنگام ارسال با اطلاعات نوبت جایگزین می‌شوند:</Text>
          <Text style={{fontSize:11,color:PURPLE,textAlign:"right",lineHeight:22,marginBottom:10}}>{"{نام_مشتری}  {نام_سالن}  {تاریخ}  {روز}  {ساعت}  {خدمت}"}</Text>
          <TextInput multiline value={smsTemplateDraft} onChangeText={setSmsTemplateDraft} textAlignVertical="top" placeholder="متن پیامک را وارد کنید..." placeholderTextColor="#A79BAF" style={{minHeight:150,maxHeight:260,backgroundColor:"#FCFAFF",borderRadius:14,padding:13,textAlign:"right",color:INK,borderWidth:1,borderColor:"#E1D7EA",fontSize:14,lineHeight:24}} />
          <Text style={{fontSize:11,color:MUTED,textAlign:"right",marginTop:8}}>این متن برای پیام تأیید نوبت و یادآور پیامکی استفاده می‌شود.</Text>
          <View style={{flexDirection:"row",gap:10,marginTop:16}}>
            <TouchableOpacity style={{flex:1,padding:13,borderRadius:13,backgroundColor:"#EAE4EF",alignItems:"center"}} onPress={()=>setSmsTemplateOpen(false)}><Text style={{color:INK,fontWeight:"800"}}>انصراف</Text></TouchableOpacity>
            <TouchableOpacity style={{flex:1,padding:13,borderRadius:13,backgroundColor:PURPLE,alignItems:"center"}} onPress={saveSmsTemplate}><Text style={{color:"#FFF",fontWeight:"900"}}>ذخیره متن</Text></TouchableOpacity>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
    <Modal visible={reminderSettingsOpen} transparent animationType="fade" onRequestClose={()=>setReminderSettingsOpen(false)}>
      <View style={{flex:1,backgroundColor:"rgba(25,15,35,0.58)",justifyContent:"center",padding:22}}><View style={{backgroundColor:"rgba(255,255,255,0.95)",borderRadius:28,padding:22,borderWidth:1,borderColor:"rgba(255,255,255,0.95)",shadowColor:"#281637",shadowOpacity:0.22,shadowRadius:24,elevation:16}}>
        <Text style={{fontSize:20,fontWeight:"900",color:INK,textAlign:"right",marginBottom:6}}>تنظیم یادآور نوبت</Text><Text style={{fontSize:12,color:MUTED,textAlign:"right",marginBottom:16}}>زمان‌هایی را که می‌خواهید اعلان دریافت کنید انتخاب کنید.</Text>
        {([{value:1440,label:"۲۴ ساعت قبل"},{value:120,label:"۲ ساعت قبل"},{value:30,label:"۳۰ دقیقه قبل"}] as const).map(item=><TouchableOpacity key={item.value} onPress={()=>toggleReminderOffset(item.value)} style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",padding:15,marginBottom:9,borderRadius:16,backgroundColor:reminderOffsets.includes(item.value)?"rgba(107,63,160,0.13)":"rgba(245,242,248,0.85)",borderWidth:1,borderColor:reminderOffsets.includes(item.value)?"rgba(107,63,160,0.4)":"rgba(220,210,230,0.7)"}}><Text style={{fontSize:14,color:INK,fontWeight:"800"}}>{reminderOffsets.includes(item.value)?"✓":"○"}</Text><Text style={{fontSize:14,color:INK,fontWeight:"800"}}>{item.label}</Text></TouchableOpacity>)}
        <TouchableOpacity style={{marginTop:8,padding:15,borderRadius:16,backgroundColor:PURPLE,alignItems:"center"}} onPress={()=>setReminderSettingsOpen(false)}><Text style={{color:"#FFF",fontWeight:"900"}}>ذخیره و بستن</Text></TouchableOpacity>
      </View></View>
    </Modal>
    <Modal visible={!!appAlert} transparent animationType="fade" onRequestClose={()=>setAppAlert(null)}>
      <View style={s.alertShade}>
        <View style={s.alertCard}>
          <Text style={s.alertTitle}>{appAlert?.title||"پیام نوبتیک"}</Text>
          {!!appAlert?.message&&<Text style={s.alertMessage}>{appAlert.message}</Text>}
          <View style={s.alertActions}>
            {(appAlert?.buttons||[{text:"باشه"}]).map((button,index)=>{
              const isSingle=(appAlert?.buttons?.length||1)===1;
              const buttonStyle=button.style==="destructive"?s.alertDanger:button.style==="cancel"?s.alertNeutral:(isSingle?s.alertPrimary:(index===0?s.alertNeutral:s.alertPrimary));
              const textStyle=button.style==="destructive"?s.alertDangerText:button.style==="cancel"?s.alertNeutralText:(isSingle?s.alertPrimaryText:(index===0?s.alertNeutralText:s.alertPrimaryText));
              return <TouchableOpacity key={index} style={[s.alertButton,buttonStyle]} onPress={()=>{setAppAlert(null);if(button.onPress) setTimeout(()=>button.onPress?.(),0);}} accessibilityRole="button"><Text style={textStyle}>{button.text==="OK"?"باشه":button.text}</Text></TouchableOpacity>;
            })}
          </View>
        </View>
      </View>
    </Modal>
  </SafeAreaView>;
}

function Stat({label,value}:{label:string;value:number}) { return <View style={s.stat}><Text style={s.statValue}>{value.toLocaleString("fa-IR")}</Text><Text style={s.statLabel}>{label}</Text></View>; }
function Section({title,children}:{title:string;children:React.ReactNode}) { return <View style={s.section}><Text style={s.sectionTitle}>{title}</Text>{children}</View>; }
function Quick({title,icon,onPress}:{title:string;icon:string;onPress:()=>void}) { const iconName=icon==="＋"?"person-add-alt-1":icon==="◷"?"event-available":icon==="﷼"?"payments":icon==="✧"?"content-cut":"assessment"; return <TouchableOpacity style={s.quick} onPress={onPress} accessibilityRole="button"><View style={s.quickIconWrap}><MaterialIcons name={iconName as any} size={24} color={PURPLE}/></View><Text style={s.quickTitle}>{title}</Text></TouchableOpacity>; }
function Empty({text}:{text:string}) { return <View style={s.empty}><Text style={s.muted}>{text}</Text></View>; }
function Field({label,value,onChange,placeholder,keyboard}:{label:string;value:string;onChange:(v:string)=>void;placeholder:string;keyboard?:"numeric"|"phone-pad"|"decimal-pad"}) { return <View style={s.field}><Text style={s.fieldLabel}>{label}</Text><TextInput style={s.input} value={value} onChangeText={onChange} placeholder={placeholder} keyboardType={keyboard||"default"} placeholderTextColor="#A79BAF"/></View>; }
function AppointmentCard({item,onSms,onPayment,onEdit,onDelete}:{item:Appointment;onSms:()=>void;onPayment:()=>void;onEdit:()=>void;onDelete:()=>void}) {
  const total=Math.max(0,Number(item.price)||0);
  const paid=Math.max(0,Number(item.paid_total)||0);
  const hasPrice=total>0;
  const balance=hasPrice?Math.max(0,total-paid):0;
  const isSettled=(hasPrice && paid>=total) || (!hasPrice && paid>0);
  const paymentStatus=hasPrice
    ? (balance>0?"مانده بدهی: "+money(balance):"تسویه کامل • مانده: ۰ تومان")
    : (paid>0?"دریافت ثبت شد • مانده: ۰ تومان":"مبلغ خدمت ثبت نشده");
  const paymentStatusStyle=isSettled?s.paidText:s.debtText;
  return <View style={s.listCard}>
    <View style={s.cardRow}><Text style={s.cardTitle}>{item.customer_name}</Text><Text style={s.timeTag}>{item.time}</Text></View>
    <Text style={s.muted}>{item.service_title} • {weekdayFa(item.date)}، {jalaliDate(item.date)}</Text>
    <Text style={s.muted}>مبلغ خدمت: {hasPrice?money(total):"ثبت نشده"} • تلفن: {item.phone||"ثبت نشده"}</Text>
    <Text style={s.muted}>اتمام کار: {item.completed_at||"ثبت نشده"} • دریافتی: {money(paid)}</Text>
    <Text style={paymentStatusStyle}>{paymentStatus}</Text>
    <View style={s.cardActions}>
      <TouchableOpacity style={s.smsButton} onPress={onSms}><Text style={s.smsText}>ارسال پیامک</Text></TouchableOpacity>
      <TouchableOpacity style={s.paymentButton} onPress={onPayment}><Text style={s.paymentText}>ثبت اتمام / دریافت</Text></TouchableOpacity>
      <TouchableOpacity style={s.editButton} onPress={onEdit}><Text style={s.paymentText}>ویرایش نوبت</Text></TouchableOpacity>
      <TouchableOpacity style={s.deleteButton} onPress={onDelete}><Text style={s.deleteText}>حذف نوبت</Text></TouchableOpacity>
    </View>
  </View>;
}

const s = StyleSheet.create({
  profileFileButton:{backgroundColor:"#EEE4F6",paddingHorizontal:13,paddingVertical:9,borderRadius:10,marginTop:10},profileFileText:{color:PURPLE,fontSize:12,fontWeight:"900"},fileBackButton:{alignSelf:"flex-start",padding:11,backgroundColor:"#EEE4F6",borderRadius:12,marginBottom:10},fileProfileCard:{backgroundColor:"#332344",borderRadius:18,padding:17,marginBottom:18,borderWidth:1,borderColor:GOLD},fileProfileTitle:{fontSize:19,fontWeight:"900",color:"#F4D58D",textAlign:"right"},fileProfileLine:{fontSize:12,color:"#F2EAF6",textAlign:"right",marginTop:6,lineHeight:21},fileSessionCard:{backgroundColor:"#FCFAFF",borderRadius:17,padding:14,marginBottom:13,borderWidth:1,borderColor:"#E5DCEC"},filePhotoActions:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:12},fileBeforeButton:{flex:1,minWidth:135,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,backgroundColor:"#F0E7F7",padding:11,borderRadius:12},fileAfterButton:{flex:1,minWidth:135,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:5,backgroundColor:"#E5F4EA",padding:11,borderRadius:12},fileBeforeText:{fontSize:11,color:"#6B3FA0",fontWeight:"900"},fileAfterText:{fontSize:11,color:"#287A55",fontWeight:"900"},filePhotoLabel:{fontSize:12,fontWeight:"900",color:INK,textAlign:"right",marginTop:13,marginBottom:8},filePhotoGrid:{flexDirection:"row",flexWrap:"wrap",gap:9},filePhotoItem:{width:"47%",aspectRatio:0.82,borderRadius:13,overflow:"hidden",backgroundColor:"#EEE8F3",position:"relative"},filePhotoImage:{width:"100%",height:"100%",resizeMode:"cover"},filePhotoDelete:{position:"absolute",top:6,right:6,width:34,height:34,borderRadius:17,backgroundColor:"rgba(255,255,255,0.94)",alignItems:"center",justifyContent:"center"},

  safe:{flex:1,backgroundColor:BG}, center:{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:BG}, brand:{color:PURPLE,fontSize:18,fontWeight:"800"},
  lockScreen:{flex:1,backgroundColor:"#180D24"},lockScroll:{flexGrow:1,justifyContent:"center",alignItems:"center",paddingHorizontal:24,paddingVertical:28},lockCard:{width:"100%",maxWidth:430,alignItems:"center",backgroundColor:"rgba(54,29,72,0.88)",borderRadius:30,borderWidth:1.5,borderColor:"#B987D6",paddingHorizontal:24,paddingTop:30,paddingBottom:24,shadowColor:"#B54CFF",shadowOpacity:0.22,shadowRadius:24,shadowOffset:{width:0,height:8},elevation:12},lockLogo:{width:116,height:116,borderRadius:28,borderWidth:1,borderColor:"#D8B879",marginBottom:12},lockTitle:{fontSize:34,fontWeight:"900",color:"#F2D9A2",marginTop:4,textAlign:"center"},lockBrandLine:{fontSize:13,color:"#E8DDF0",marginTop:7,textAlign:"center"},lockDivider:{height:1,width:"78%",backgroundColor:"rgba(226,193,133,0.48)",marginTop:22,marginBottom:20},lockProfileText:{fontSize:12,color:"#E4DCEB",marginTop:5,textAlign:"center"},lockSub:{fontSize:14,color:"#E4D6ED",marginTop:0,marginBottom:18,textAlign:"center"},lockInput:{width:"100%",backgroundColor:"#281936",borderColor:"#715080",borderWidth:1,borderRadius:16,paddingHorizontal:18,paddingVertical:17,color:"#FFF",textAlign:"right",fontSize:16},primaryWide:{width:"100%",backgroundColor:"#9D63C5",borderColor:"#D9B5F0",borderWidth:1,padding:17,borderRadius:17,alignItems:"center",marginTop:14},primaryText:{color:"#FFF",fontWeight:"900",fontSize:16},bioButton:{width:"100%",padding:16,marginTop:12,borderRadius:17,borderWidth:1,borderColor:"#B987D6",alignItems:"center",backgroundColor:"rgba(255,255,255,0.035)"},bioText:{color:"#F0E4F8",fontWeight:"800",fontSize:15},lockTagline:{fontSize:13,color:"#C9A5DD",marginTop:26,textAlign:"center"},
  header:{paddingHorizontal:16,paddingTop:Platform.OS==="android"?(StatusBar.currentHeight||24)+8:10,paddingBottom:10,minHeight:68,flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12},menuButton:{width:48,height:48,borderRadius:16,backgroundColor:"rgba(255,255,255,0.88)",borderWidth:1,borderColor:"#E4D9ED",alignItems:"center",justifyContent:"center"},menuButtonText:{fontSize:22,color:PURPLE,fontWeight:"900"},headerHeading:{flex:1,alignItems:"flex-end"},headerSubtitle:{fontSize:10,color:MUTED,marginTop:2},headerLogo:{width:38,height:38,borderRadius:11},eyebrow:{fontSize:9,letterSpacing:2,color:MUTED,fontWeight:"800"},headerTitle:{fontSize:17,fontWeight:"900",color:INK,marginTop:3,flexShrink:1},avatar:{width:42,height:42,borderRadius:15,backgroundColor:"#E9DDF4",alignItems:"center",justifyContent:"center"},avatarText:{fontSize:22,color:PURPLE},
  content:{padding:16,paddingBottom:176},profileCard:{backgroundColor:"#332344",borderRadius:19,padding:17,marginBottom:14,borderWidth:1,borderColor:"#C9C7D1"},profileTitle:{fontSize:18,fontWeight:"900",color:"#FFFFFF",textAlign:"right",marginBottom:7},profileLine:{fontSize:12,color:"#E4DCEB",textAlign:"right",lineHeight:22},profileHint:{fontSize:11,color:"#D0C5DA",textAlign:"right",lineHeight:20},saveProfileButton:{backgroundColor:PURPLE,padding:13,borderRadius:12,alignItems:"center",marginTop:6},hero:{backgroundColor:"#38264B",borderRadius:24,padding:22,marginBottom:14},heroSmall:{color:"#D7C4E9",fontSize:13,textAlign:"center"},heroTitle:{color:"#FFF",fontSize:24,fontWeight:"900",marginTop:8,textAlign:"center"},heroDate:{color:"#E1D3ED",fontSize:12,marginTop:8,textAlign:"center"},heroJalaliDate:{color:"#F4D58D",fontSize:19,fontWeight:"900",marginTop:5,textAlign:"center"},stats:{flexDirection:"row",gap:9,marginBottom:22},stat:{flex:1,backgroundColor:"#FCFAFF",borderRadius:17,paddingVertical:15,alignItems:"center",borderWidth:1,borderColor:"#E5DCEC"},statValue:{fontSize:22,fontWeight:"900",color:PURPLE},statLabel:{fontSize:11,color:MUTED,marginTop:4},
  section:{marginBottom:22},sectionTitle:{fontSize:17,fontWeight:"900",color:INK,marginBottom:12,textAlign:"right"},quickGrid:{flexDirection:"row",flexWrap:"wrap",gap:9},quick:{width:"48%",minHeight:72,backgroundColor:"#FFFFFF",borderRadius:18,paddingVertical:11,paddingHorizontal:12,borderWidth:1,borderColor:"#E9E0EF",flexDirection:"row",alignItems:"center",gap:11,shadowColor:"#352044",shadowOpacity:0.045,shadowRadius:8,shadowOffset:{width:0,height:3},elevation:2},quickIconWrap:{width:44,height:44,borderRadius:22,backgroundColor:"#F0E7F7",alignItems:"center",justifyContent:"center",borderWidth:1,borderColor:"#E5D6EF"},quickTitle:{fontSize:13,fontWeight:"800",color:INK,flex:1,textAlign:"right"},
  muted:{fontSize:12,color:MUTED,lineHeight:21,textAlign:"right"},listCard:{backgroundColor:"#FCFAFF",padding:15,borderRadius:16,marginTop:10,borderWidth:1,borderColor:"#E5DCEC"},cardTitle:{fontSize:15,fontWeight:"800",color:INK,textAlign:"right"},cardRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},timeTag:{backgroundColor:"#F0E7F7",color:PURPLE,paddingHorizontal:10,paddingVertical:5,borderRadius:9,fontWeight:"800"},addButton:{backgroundColor:"#EDE2F5",padding:13,borderRadius:13,alignItems:"center"},addText:{color:PURPLE,fontWeight:"900"},smsButton:{alignSelf:"flex-start",backgroundColor:"#F0E7F7",paddingHorizontal:13,paddingVertical:8,borderRadius:10,marginTop:10},smsText:{color:PURPLE,fontSize:12,fontWeight:"800"},empty:{padding:25,alignItems:"center",backgroundColor:"#FCFAFF",borderRadius:15,marginTop:10},
  navOuter:{position:"absolute",left:12,right:12,bottom:10},navFloating:{flexDirection:"row",alignItems:"center",justifyContent:"space-around",backgroundColor:"rgba(255,255,255,0.98)",borderRadius:24,paddingHorizontal:5,paddingTop:9,paddingBottom:8,borderWidth:1,borderColor:"#E6DCEC",shadowColor:"#332344",shadowOpacity:0.14,shadowRadius:18,shadowOffset:{width:0,height:7},elevation:12},navItem:{flex:1,minHeight:48,alignItems:"center",justifyContent:"center",gap:2},navLabel:{fontSize:10,color:"#A89CB2",marginTop:2},navActive:{color:PURPLE,fontWeight:"900"},navAdd:{minWidth:76,minHeight:62,alignItems:"center",justifyContent:"center",backgroundColor:PURPLE,borderRadius:19,paddingHorizontal:10,paddingVertical:7,marginTop:-20,borderWidth:1,borderColor:GOLD,shadowColor:PURPLE,shadowOpacity:0.28,shadowRadius:10,elevation:7},navAddLabel:{fontSize:10,color:"#FFFFFF",fontWeight:"900",marginTop:1},drawerLayer:{position:"absolute",top:0,left:0,right:0,bottom:0,zIndex:30,flexDirection:"row-reverse"},drawerScrim:{position:"absolute",top:0,left:0,right:0,bottom:0,backgroundColor:"rgba(24,15,34,0.48)"},drawerPanel:{width:"84%",maxWidth:360,height:"100%",backgroundColor:"#F8F3FC",paddingTop:Platform.OS==="android"?(StatusBar.currentHeight||24)+12:28,paddingHorizontal:18,borderTopLeftRadius:26,borderBottomLeftRadius:26,borderWidth:1,borderColor:"#FFFFFF"},drawerBrand:{backgroundColor:"#332344",borderRadius:22,padding:20,alignItems:"center",marginBottom:20,borderWidth:1,borderColor:GOLD},drawerLogo:{width:70,height:70,borderRadius:18,marginBottom:8},drawerTitle:{fontSize:22,fontWeight:"900",color:"#F4D58D"},drawerSalon:{fontSize:14,fontWeight:"800",color:"#FFFFFF",marginTop:7},drawerCaption:{fontSize:11,color:"#E6DCEC",marginTop:5},drawerGroupLabel:{fontSize:11,fontWeight:"900",color:"#8D7A99",textAlign:"right",marginTop:5,marginBottom:9,paddingHorizontal:5},drawerItem:{flexDirection:"row-reverse",alignItems:"center",gap:14,minHeight:50,backgroundColor:"rgba(255,255,255,0.88)",paddingVertical:11,paddingHorizontal:16,borderRadius:15,marginBottom:8,borderWidth:1,borderColor:"#E8DFF0"},drawerItemIcon:{fontSize:20,color:PURPLE,width:25,textAlign:"center"},drawerItemText:{fontSize:14,color:INK,fontWeight:"800",flex:1,textAlign:"right"},drawerFoot:{marginTop:"auto",padding:14,backgroundColor:"#EEE6F4",borderRadius:14,marginBottom:22},drawerFootText:{fontSize:10,color:MUTED,textAlign:"center",lineHeight:19},
  scheduleCard:{backgroundColor:"#FCFAFF",borderRadius:18,padding:13,borderWidth:1,borderColor:"#E9DDF1"},scheduleHeader:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingBottom:10,marginBottom:5,borderBottomWidth:1,borderBottomColor:"#F0EAF4"},scheduleCount:{fontSize:13,fontWeight:"900",color:PURPLE},scheduleCaption:{fontSize:10,color:MUTED},scheduleRow:{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:9,borderBottomWidth:1,borderBottomColor:"#F4F0F6"},scheduleStatus:{minWidth:62,paddingVertical:7,borderRadius:9,alignItems:"center"},scheduleBusy:{backgroundColor:"#FCE8E8"},scheduleFree:{backgroundColor:"#E5F4EA"},schedulePast:{backgroundColor:"#EAE6ED"},scheduleStatusText:{fontSize:11,fontWeight:"900",color:INK},scheduleTimes:{flex:1,alignItems:"flex-end"},scheduleTime:{fontSize:13,fontWeight:"900",color:INK},scheduleCustomer:{fontSize:11,color:MUTED,marginTop:3},scheduleLegend:{flexDirection:"row",justifyContent:"center",gap:20,paddingTop:10},legendBusy:{fontSize:11,color:"#B94B4B",fontWeight:"800"},legendFree:{fontSize:11,color:"#39845D",fontWeight:"800"},
  aboutHero:{backgroundColor:"#281637",borderRadius:24,padding:24,alignItems:"center",marginBottom:14,borderWidth:1,borderColor:"#C8A66A"},aboutLogo:{width:132,height:132,borderRadius:28,marginBottom:12},aboutTitle:{fontSize:22,fontWeight:"900",color:"#F4D58D",textAlign:"center"},aboutSubtitle:{fontSize:12,color:"#E8DDF0",marginTop:8},aboutVersion:{fontSize:11,color:"#D8B875",marginTop:10},aboutCard:{backgroundColor:"#FCFAFF",borderRadius:18,padding:17,marginBottom:12,borderWidth:1,borderColor:"#E9DDF1"},aboutSectionTitle:{fontSize:16,fontWeight:"900",color:PURPLE,textAlign:"right",marginBottom:10},aboutBody:{fontSize:13,color:INK,lineHeight:25,textAlign:"right"},aboutRow:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",paddingVertical:10,borderBottomWidth:1,borderBottomColor:"#F1ECF4"},aboutLabel:{fontSize:12,color:MUTED},aboutValue:{fontSize:13,color:INK,fontWeight:"800",textAlign:"right",flexShrink:1},aboutFooter:{fontSize:13,color:PURPLE,fontWeight:"900",textAlign:"center",marginVertical:18},
  financeHero:{backgroundColor:"#332344",borderRadius:20,padding:20,alignItems:"center",marginBottom:12},financeCaption:{fontSize:12,color:"#E5D9EE",textAlign:"center"},financeBalance:{fontSize:25,fontWeight:"900",marginVertical:8},financeStats:{flexDirection:"row",gap:10,marginBottom:12},financeStat:{flex:1,backgroundColor:"#FCFAFF",borderRadius:15,padding:14,borderWidth:1,borderColor:"#E5DCEC"},financeStatLabel:{fontSize:11,color:MUTED,textAlign:"right"},financeIncome:{fontSize:15,fontWeight:"900",color:"#39845D",textAlign:"right",marginTop:8},financeExpense:{fontSize:15,fontWeight:"900",color:"#B45353",textAlign:"right",marginTop:8},
  reportCard:{backgroundColor:"#FCFAFF",borderRadius:16,padding:17,marginBottom:10},exportButton:{flex:1,backgroundColor:"#EDE2F5",padding:13,borderRadius:12,alignItems:"center",marginBottom:14},exportText:{color:PURPLE,fontWeight:"900",fontSize:13},editButton:{backgroundColor:"#E7F3EC",paddingHorizontal:14,paddingVertical:8,borderRadius:10,marginTop:10},deleteButton:{backgroundColor:"#FCE8E8",paddingHorizontal:14,paddingVertical:8,borderRadius:10,marginTop:10},deleteText:{color:"#B45353",fontSize:12,fontWeight:"800"},debtText:{fontSize:12,color:"#B45353",fontWeight:"900",textAlign:"right",marginTop:7},paidText:{fontSize:12,color:"#39845D",fontWeight:"900",textAlign:"right",marginTop:7},cardActions:{flexDirection:"row",alignItems:"center",gap:8,flexWrap:"wrap"},paymentButton:{backgroundColor:"#E7F3EC",paddingHorizontal:13,paddingVertical:8,borderRadius:10,marginTop:10},paymentText:{color:"#34734F",fontSize:12,fontWeight:"800"},reportValue:{fontSize:22,color:PURPLE,fontWeight:"900",textAlign:"right",marginTop:5},hint:{fontSize:11,color:MUTED,lineHeight:19,textAlign:"right",marginTop:8},
  daySummary:{backgroundColor:"#332344",borderRadius:13,padding:12,marginTop:8,marginBottom:8,flexDirection:"row",justifyContent:"space-between",alignItems:"center"},daySummaryTitle:{fontSize:12,color:"#FFF",fontWeight:"800"},daySummaryCount:{fontSize:12,color:"#F4D58D",fontWeight:"900"},daySegment:{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:8,borderBottomWidth:1,borderBottomColor:"#EEE7F3"},
  daySegmentBadge:{minWidth:62,paddingVertical:7,borderRadius:9,alignItems:"center"},
  heroCentered:{alignItems:"center"},
  timePickerRow:{backgroundColor:"#FCFAFF",borderRadius:14,borderWidth:1,borderColor:"#E1D7EA",padding:10,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:18,marginBottom:12},
  timePickerUnit:{alignItems:"center",minWidth:72,gap:4},timeStep:{width:42,height:32,borderRadius:9,backgroundColor:"#F0E7F7",alignItems:"center",justifyContent:"center"},timeStepText:{fontSize:18,color:PURPLE,fontWeight:"900"},timePickerValue:{fontSize:24,fontWeight:"900",color:INK},timePickerLabel:{fontSize:11,color:MUTED},timeColon:{fontSize:24,fontWeight:"900",color:PURPLE},
  alertShade:{flex:1,backgroundColor:"rgba(25,15,35,0.62)",justifyContent:"center",alignItems:"center",padding:22},alertCard:{width:"100%",maxWidth:420,backgroundColor:"#FFFCFF",borderRadius:24,padding:22,borderWidth:1,borderColor:"#E7DCEB",shadowColor:"#24152F",shadowOpacity:0.22,shadowRadius:24,shadowOffset:{width:0,height:9},elevation:16},alertTitle:{fontSize:19,fontWeight:"900",color:INK,textAlign:"right",marginBottom:8},alertMessage:{fontSize:13,color:"#5F5368",textAlign:"right",lineHeight:24},alertActions:{flexDirection:"row",gap:9,justifyContent:"flex-start",marginTop:20,flexWrap:"wrap"},alertButton:{minWidth:92,minHeight:48,paddingHorizontal:18,paddingVertical:12,borderRadius:14,alignItems:"center",justifyContent:"center"},alertPrimary:{backgroundColor:PURPLE},alertNeutral:{backgroundColor:"#F0EAF4",borderWidth:1,borderColor:"#E4D9EA"},alertDanger:{backgroundColor:"#FCE9EA",borderWidth:1,borderColor:"#F3C9CD"},alertPrimaryText:{color:"#FFFFFF",fontWeight:"900",fontSize:14},alertNeutralText:{color:INK,fontWeight:"800",fontSize:14},alertDangerText:{color:"#A93643",fontWeight:"900",fontSize:14},
  modalShade:{flex:1,backgroundColor:"rgba(25,15,35,0.55)",justifyContent:"flex-end"},modalBox:{backgroundColor:BG,borderTopLeftRadius:25,borderTopRightRadius:25,padding:20,maxHeight:"92%"},modalTitle:{fontSize:19,fontWeight:"900",color:INK,textAlign:"right",marginBottom:16},field:{marginBottom:12},fieldLabel:{fontSize:12,fontWeight:"800",color:INK,textAlign:"right",marginBottom:6},input:{backgroundColor:"#FCFAFF",borderRadius:12,padding:13,textAlign:"right",color:INK,borderWidth:1,borderColor:"#E1D7EA"},modalActions:{flexDirection:"row",gap:10,marginTop:14},cancelButton:{flex:1,padding:14,alignItems:"center",borderRadius:12,backgroundColor:"#EAE4EF"},cancelText:{color:INK,fontWeight:"800"},saveButton:{flex:1,padding:14,alignItems:"center",borderRadius:12,backgroundColor:PURPLE},chips:{flexDirection:"row",flexWrap:"wrap",gap:7,marginBottom:12},chip:{backgroundColor:"#FCFAFF",padding:9,borderRadius:10,borderWidth:1,borderColor:"#E6DDEC"},chipOn:{backgroundColor:"#E9DDF4",borderColor:PURPLE},chipText:{fontSize:12,color:INK},
  dropdownButton:{backgroundColor:"#FCFAFF",borderRadius:12,padding:14,borderWidth:1,borderColor:"#DCCCE9",flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginBottom:8},dropdownValue:{fontSize:13,color:INK,fontWeight:"700"},dropdownArrow:{fontSize:18,color:PURPLE,fontWeight:"900"},dropdownList:{backgroundColor:"#FCFAFF",borderRadius:12,borderWidth:1,borderColor:"#E1D7EA",marginBottom:14,overflow:"hidden"},dropdownOption:{paddingVertical:12,paddingHorizontal:14,borderBottomWidth:1,borderBottomColor:"#F0EAF4"},dropdownOptionOn:{backgroundColor:"#F0E7F7"},dropdownOptionText:{fontSize:13,color:INK,textAlign:"right"},dropdownOptionTextOn:{color:PURPLE,fontWeight:"900"},dropdownAdd:{padding:12,backgroundColor:"#F7F1FB",alignItems:"center"},dropdownAddText:{color:PURPLE,fontWeight:"900",fontSize:12},weekHeading:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},weekNav:{flexDirection:"row",gap:6},weekArrow:{width:34,height:34,borderRadius:10,backgroundColor:"#E9DDF4",alignItems:"center",justifyContent:"center"},weekArrowText:{fontSize:22,color:PURPLE,fontWeight:"900"},selectedDate:{textAlign:"right",fontSize:13,fontWeight:"900",color:PURPLE,marginBottom:9},weekStrip:{gap:8,paddingBottom:12},dayCell:{width:76,minHeight:82,backgroundColor:"#FCFAFF",borderRadius:14,borderWidth:1,borderColor:"#E1D7EA",alignItems:"center",justifyContent:"center",padding:8},dayCellOn:{backgroundColor:PURPLE,borderColor:PURPLE},dayName:{fontSize:11,color:MUTED,fontWeight:"800"},dayNumber:{fontSize:20,color:INK,fontWeight:"900",marginTop:3},dayMonth:{fontSize:10,color:MUTED,marginTop:2},dayTextOn:{color:"#FFF"},timeGrid:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:5},timeCell:{width:"22%",minWidth:65,backgroundColor:"#FCFAFF",borderRadius:11,borderWidth:1,borderColor:"#E1D7EA",paddingVertical:11,alignItems:"center"},timeCellOn:{backgroundColor:"#E9DDF4",borderColor:PURPLE,borderWidth:2},timeCellBusy:{backgroundColor:"#EEEAF0",borderColor:"#E5E0E8"},timeText:{fontSize:13,color:INK,fontWeight:"700"},timeTextOn:{color:PURPLE,fontWeight:"900"},timeTextBusy:{color:"#B6AEBB",textDecorationLine:"line-through"},dateHint:{fontSize:11,color:MUTED,textAlign:"right",marginTop:12}
});