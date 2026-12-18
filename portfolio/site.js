"use strict";
const byId = id => document.getElementById(id);
const root = document.documentElement;
const origin = new URL(byId("go").href).origin;
const pages = {
  7: "Báo cáo kết quả hoạt động kinh doanh · Mã số 10\nDoanh thu thuần năm 2025    450.474.531.227 VND\nDoanh thu thuần năm 2024    355.507.372.286 VND",
  9: "Thuyết minh báo cáo tài chính\n“Tổng số nhân viên của Công ty tại ngày 31/12/2025 là 399 người.”",
  15: "Thuyết minh chi phí trả trước ngắn hạn\nChi phí đào tạo    110.993.937 VND"
};
// Condensed from the five public, completed BBS Guest turns. No private API or PDF.
const examples = [
 ["Doanh thu 2025","Doanh thu thuần của Vicem Bao bì Bút Sơn năm 2025 là bao nhiêu?","Doanh thu thuần năm 2025 là 450.474.531.227 đồng.",[7]],
 ["Doanh thu 2024","Còn năm trước thì sao?","Năm 2024, doanh thu thuần đạt 355.507.372.286 đồng.",[7]],
 ["Tốc độ tăng trưởng","Doanh thu thuần năm 2025 tăng bao nhiêu so với năm 2024?","Doanh thu thuần tăng 94.967.158.941 đồng, tương đương 26,71%.\n\n450.474.531.227 − 355.507.372.286 = 94.967.158.941\n94.967.158.941 ÷ 355.507.372.286 × 100 ≈ 26,71%",[7]],
 ["Quy mô nhân sự","Cuối năm 2025 công ty có bao nhiêu nhân viên?","Công ty có 399 nhân viên tại ngày 31/12/2025.",[9]],
 ["Tóm tắt ba chỉ tiêu","Doanh thu thuần tăng bao nhiêu, công ty có bao nhiêu nhân viên và chi phí đào tạo trả trước ngắn hạn là bao nhiêu?","Doanh thu thuần tăng 94.967.158.941 đồng.\nCuối năm 2025, công ty có 399 nhân viên.\nChi phí đào tạo trả trước ngắn hạn là 110.993.937 đồng.",[7,9,15]]
];
function options(parent, labels, select, chosen) {
 const buttons = labels.map((label,i)=>{
  const b=document.createElement("button");
  b.textContent=label;
  b.onclick=()=>activate(i);
  return b;
 });
 function activate(index) {
  buttons.forEach((button,i)=>button.setAttribute("aria-pressed",String(i===index)));
  select(index);
 }
 parent.replaceChildren(...buttons);
 activate(chosen);
 parent.scrollLeft=buttons[chosen].offsetLeft-buttons[0].offsetLeft;
}
let selected=0;
function links(){
 const theme="&theme="+root.dataset.theme;
 byId("go").href=origin+(byId("demo").hidden?"/documents?guest=1":"/chat?guest=1&sample="+(selected+1))+theme;
 document.querySelector(".workspace").href=origin+"/documents?guest=1"+theme;
}
function show(i) {
 selected=i;
 links();
 const [,question,answer,refs]=examples[i];
 byId("question").textContent=question;
 byId("answer").textContent=answer;
 options(byId("sources"),refs.map(n=>"Trang "+n),index=>{
  byId("evidence").textContent=pages[refs[index]];
 },0);
}
function connection(state, label, note) {
 byId("connection").dataset.state=state;
 byId("status").textContent=label;
 byId("hint").textContent=note;
 byId("go").hidden=state!=="ready";
 byId("retry").hidden=state!=="error";
 byId("stay").hidden=state!=="waiting" || !destination;
}
let active, destination;
function waiting(){
 connection("waiting",destination?"Đang mở ứng dụng…":"Đang khởi động ứng dụng…",
  destination?"Sẽ tự chuyển khi kết nối thành công. Bạn có thể ở lại xem mẫu.":"Có thể mất khoảng một phút. Chọn câu hỏi và trang nguồn để xem ngay.");
}
function stay(){
 destination=undefined;
 if(byId("connection").dataset.state==="waiting")waiting();
}
byId("stay").onclick=stay;
for (const link of document.querySelectorAll(".enter,.workspace")) {
 link.onclick=event=>{
  if(event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  if(byId("connection").dataset.state==="ready" && !active?.signal.aborted) return;
  event.preventDefault();
  destination=link.href;
  if(byId("home").hidden===false)location.hash="demo";
  else if(byId("connection").dataset.state==="error") start();
  else waiting();
 };
}
document.addEventListener("click",e=>{
 if(e.target.closest("a[href^='#']")) stay();
});
async function start() {
 active?.abort();
 const controller = active = new AbortController();
 const deadline = AbortSignal.timeout(115000);
 const signal=AbortSignal.any([controller.signal,deadline]);
 waiting();
 for (const delay of [0,1200,3200,6500]) {
  if (signal.aborted || !navigator.onLine) break;
  if(delay) await new Promise(resolve=>setTimeout(resolve,delay));
  if (signal.aborted) break;
  try {
   const response=await fetch(origin+"/api/health",{cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",signal:AbortSignal.any([signal,AbortSignal.timeout(90000)])});
   const data=response.ok?await response.json():null;
   if (signal.aborted) break;
   if(data?.status==="ready"){
    connection("ready","Ứng dụng đã sẵn sàng","Mở bản đầy đủ để xem PDF, phát lại các bước và khám phá đồ thị.");
    if(destination) location.assign(destination);
    return;
   }
   if(data?.status!=="starting" && ![408,500,502,503,504].includes(response.status)) break;
  } catch { if(signal.aborted) break; }
  waiting();
 }
 if(controller.signal.aborted)return;
 destination=undefined;
 connection("error",!navigator.onLine?"Thiết bị đang ngoại tuyến":deadline.aborted?"Máy chủ phản hồi quá chậm":"Chưa kết nối được máy chủ","Bạn vẫn có thể đọc nội dung mẫu và thử kết nối lại.");
}
function navigate(){
 if(location.hash==="#main")return;
 const id=location.hash==="#library"?"library":["#demo","#growth"].includes(location.hash)?"demo":"home";
 for(const page of ["home","demo","library"])byId(page).hidden=id!==page;
 byId("connection").hidden=id==="home";
 if(id==="home"){active?.abort();destination=undefined;}
 else {
  const demo=id==="demo";
  if(demo)options(byId("questions"),examples.map(x=>x[0]),show,location.hash==="#growth"?2:selected);
  links();
  byId("go").textContent=demo?"Mở demo đầy đủ →":"Mở thư viện mẫu →";
  byId(id).querySelector("h1").focus({preventScroll:true});
  if(!active || active.signal.aborted)start();
 }
 window.scrollTo(0,0);
}
byId("retry").onclick=start;
document.querySelector(".skip").onclick=e=>{e.preventDefault();byId("main").focus()};
window.addEventListener("hashchange",navigate);
document.addEventListener("visibilitychange",()=>root.toggleAttribute("data-hidden",document.hidden));
window.addEventListener("pagehide",()=>active?.abort());
window.addEventListener("pageshow",e=>{if(e.persisted){destination=undefined;navigate()}});
const stages=[
 "Tác nhân tìm kiếm lấy hai ô cùng dòng mã số 10 trên trang 7.",
 "Calculator tính chênh lệch 94.967.158.941 đồng, rồi chia cho doanh thu năm 2024.",
 "Tác nhân kiểm chứng đối chiếu hai kỳ, đơn vị và ô nguồn trước khi trả lời."
];
const steps=document.querySelectorAll(".steps button");
steps.forEach((button,i)=>button.onclick=()=>{
 steps.forEach(b=>b.setAttribute("aria-pressed",String(b===button)));
 byId("explain").textContent=stages[i];
});

// One draw per theme. The winding lines extend the FinTrace landing artwork.
function draw() {
 const c=byId("wave").getContext("2d");
 c.clearRect(0,0,1000,1000);
 const grad=c.createLinearGradient(120,200,860,760);
 grad.addColorStop(0,root.dataset.theme==="dark"?"#78afff":"#214de9");
 grad.addColorStop(1,"#00b8ab");
 c.strokeStyle=grad;
 c.lineWidth=1.7;
 c.globalAlpha=.39;
 for(let i=0;i<68;i++){
  c.beginPath();
  for(let j=0;j<=280;j++){
   const a=j*Math.PI/140;
   const r=405+54*Math.sin(4*a+i/16)+30*Math.cos(2*a-i/18);
   c.lineTo(500+r*Math.cos(a),500+r*Math.sin(a)*.97);
  }
  c.stroke();
 }
}
root.dataset.theme=matchMedia("(prefers-color-scheme:dark)").matches?"dark":"light";
try {
 const saved=localStorage.getItem("ft-theme");
 if(saved==="light"||saved==="dark")root.dataset.theme=saved;
} catch {}
byId("theme").onclick=()=>{
 root.dataset.theme=root.dataset.theme==="dark"?"light":"dark";
 try{localStorage.setItem("ft-theme",root.dataset.theme)}catch{}
 links();
 draw();
};
navigate();
draw();
