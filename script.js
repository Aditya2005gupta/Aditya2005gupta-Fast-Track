// ========================================
// FOCUSTICK 3.0 — timer, question tracking and reports
// ========================================

let selectedSubject = "Maths";
let selectedMinutes = 30;
let totalSeconds = 1800;
let elapsedSeconds = 0;
let timer = null;
let startedAt = null;
let pausedSeconds = 0;
let audioContext = null;
let pendingSession = null;

let history = [];
try {
  const saved = JSON.parse(localStorage.getItem("focusTickHistory") || "[]");
  history = Array.isArray(saved) ? saved : [];
} catch (error) {
  history = [];
}

// Older FocusTick records are kept and given safe default question values.
history = history.map(session => ({
  ...session,
  attempted: Number(session.attempted) || 0,
  correct: Number(session.correct) || 0
}));

let dailyTargets = { minutes: 180, questions: 100 };
try {
  const savedTargets = JSON.parse(localStorage.getItem("focusTickTargets") || "null");
  if (savedTargets && Number(savedTargets.minutes) > 0 && Number(savedTargets.questions) > 0) {
    dailyTargets = {
      minutes: Number(savedTargets.minutes),
      questions: Number(savedTargets.questions)
    };
  }
} catch (error) {
  // Keep the default targets if saved settings are unreadable.
}

const $ = id => document.getElementById(id);

function updateClock() {
  const now = new Date();
  $("liveTime").textContent = now.toLocaleTimeString("en-IN", { hour12: true });
  $("liveDate").textContent = now.toLocaleDateString("en-IN", {
    weekday: "long", day: "numeric", month: "long", year: "numeric"
  });
}
updateClock();
setInterval(updateClock, 1000);

// Navigation
document.querySelectorAll(".tab").forEach(button => {
  button.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(tab => tab.classList.remove("active"));
    document.querySelectorAll(".page").forEach(page => page.classList.remove("active"));
    button.classList.add("active");
    $(button.dataset.tab).classList.add("active");
    renderDashboard();
    renderHistory();
  });
});

// Subject selection
document.querySelectorAll(".subject-btn").forEach(button => {
  button.addEventListener("click", () => {
    if (timer !== null || pendingSession) {
      $("message").textContent = "Finish or reset the current session before changing subjects.";
      return;
    }
    document.querySelectorAll(".subject-btn").forEach(btn => btn.classList.remove("active"));
    button.classList.add("active");
    selectedSubject = button.dataset.subject;
    $("gkSection").hidden = selectedSubject !== "GK/GS";
    $("message").textContent = selectedSubject + " selected. Ready to focus!";
  });
});

function getCurrentSubject() {
  return selectedSubject === "GK/GS" ? "GK/GS - " + $("gkCategory").value : selectedSubject;
}

// Timer display and duration
function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remaining = seconds % 60;
  return String(minutes).padStart(2, "0") + ":" + String(remaining).padStart(2, "0");
}

function formatMinutes(minutes) {
  minutes = Math.round(Number(minutes) || 0);
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (hours === 0) return mins + " min";
  if (mins === 0) return hours + " hr";
  return hours + " hr " + mins + " min";
}

function updateDisplay() {
  const remaining = Math.max(0, totalSeconds - elapsedSeconds);
  $("timer").textContent = formatTime(remaining);
  $("progressBar").style.width = (elapsedSeconds / totalSeconds * 100) + "%";
  $("progressText").textContent = formatTime(elapsedSeconds) + " completed";
  $("timerStatus").textContent = timer !== null ? "FOCUS IN PROGRESS" : "READY TO FOCUS";
}

function setDuration(minutes) {
  if (timer !== null || pendingSession) return;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440) {
    $("message").textContent = "Choose between 1 and 1440 minutes.";
    return;
  }
  selectedMinutes = minutes;
  totalSeconds = minutes * 60;
  elapsedSeconds = 0;
  pausedSeconds = 0;
  document.querySelectorAll(".preset").forEach(button => {
    button.classList.toggle("active", Number(button.dataset.time) === minutes);
  });
  $("customTime").value = "";
  $("message").textContent = minutes + " minute session selected.";
  updateDisplay();
}

document.querySelectorAll(".preset").forEach(button => {
  button.addEventListener("click", () => setDuration(Number(button.dataset.time)));
});
$("customTime").addEventListener("change", event => {
  const minutes = Number(event.target.value);
  if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 1440) {
    setDuration(minutes);
    event.target.value = minutes;
  } else {
    $("message").textContent = "Enter a valid duration between 1 and 1440.";
  }
});

// Sound system
function initializeAudio() {
  const AudioClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioClass) return;
  if (!audioContext) audioContext = new AudioClass();
  if (audioContext.state === "suspended") audioContext.resume();
}

function playTone(frequency, startTime, duration, volume = 0.25) {
  if (!audioContext || audioContext.state !== "running") return;
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = "sine";
  oscillator.frequency.setValueAtTime(frequency, startTime);
  gain.gain.setValueAtTime(volume, startTime);
  gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
  oscillator.connect(gain);
  gain.connect(audioContext.destination);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration);
}

function intervalSound() {
  if (!$("soundEnabled").checked) return;
  initializeAudio();
  if (!audioContext) return;
  const now = audioContext.currentTime;
  playTone(880, now, 0.35, 0.22);
  playTone(660, now + 0.4, 0.35, 0.22);
}

function completionSound() {
  if (!$("soundEnabled").checked) return;
  initializeAudio();
  if (audioContext) {
    const now = audioContext.currentTime;
    [[523,0],[659,.25],[784,.50],[1046,.85],[784,1.20],[1046,1.55],[1318,1.90]]
      .forEach(([frequency, delay]) => playTone(frequency, now + delay, 0.55, 0.32));
  }
  if ("speechSynthesis" in window) {
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(
      "Congratulations! You have done it! Your focus session is completed."
    );
    speech.rate = 0.9;
    speech.pitch = 1.15;
    speech.volume = 1;
    setTimeout(() => window.speechSynthesis.speak(speech), 2200);
  }
}

// Timer controls
function startTimer() {
  if (timer !== null || pendingSession) return;
  if (elapsedSeconds >= totalSeconds) {
    $("message").textContent = "Reset the timer to start again.";
    return;
  }
  initializeAudio();
  startedAt = Date.now();
  $("timerStatus").textContent = "FOCUS IN PROGRESS";
  $("message").textContent = "Stay focused. Every minute counts!";
  timer = setInterval(updateTimer, 200);
}

function updateTimer() {
  const previousElapsed = elapsedSeconds;
  elapsedSeconds = Math.min(totalSeconds,
    pausedSeconds + Math.floor((Date.now() - startedAt) / 1000));
  checkIntervalAlerts(previousElapsed, elapsedSeconds);
  updateDisplay();
  if (elapsedSeconds >= totalSeconds) completeSession();
}

function checkIntervalAlerts(previous, current) {
  const intervalSeconds = Number($("interval").value) * 60;
  const oldCount = Math.floor(previous / intervalSeconds);
  const newCount = Math.floor(current / intervalSeconds);
  if (newCount > oldCount) {
    for (let i = oldCount + 1; i <= newCount; i++) {
      if (i * intervalSeconds < totalSeconds) {
        intervalSound();
        $("message").textContent = (i * Number($("interval").value)) +
          " minute(s) completed! Keep going!";
      }
    }
  }
}

function pauseTimer() {
  if (timer === null) return;
  clearInterval(timer);
  timer = null;
  pausedSeconds = elapsedSeconds;
  $("timerStatus").textContent = "PAUSED";
  $("message").textContent = "Timer paused. Resume when ready.";
}

function resetTimer() {
  if (pendingSession) {
    $("message").textContent = "Please save or close the completed session results first.";
    return;
  }
  clearInterval(timer);
  timer = null;
  elapsedSeconds = 0;
  pausedSeconds = 0;
  startedAt = null;
  updateDisplay();
  $("timerStatus").textContent = "READY TO FOCUS";
  $("message").textContent = "Timer reset. Ready for a new session!";
}

function completeSession() {
  clearInterval(timer);
  timer = null;
  elapsedSeconds = totalSeconds;
  pausedSeconds = 0;
  startedAt = null;
  updateDisplay();

  pendingSession = {
    date: new Date().toISOString(),
    minutes: selectedMinutes,
    subject: getCurrentSubject(),
    mode: $("mode").value,
    attempted: 0,
    correct: 0
  };
  $("completedDetails").textContent =
    selectedMinutes + " minutes | " + pendingSession.subject + " | " + pendingSession.mode;
  $("attemptedInput").value = 0;
  $("correctInput").value = 0;
  $("resultError").textContent = "";
  $("completionModal").hidden = false;
  $("timerStatus").textContent = "COMPLETED";
  $("message").textContent = "Congratulations! Record your practice results.";
  completionSound();
}

// Save completed session + optional question results
$("saveSessionBtn").addEventListener("click", () => {
  if (!pendingSession) return;
  const attempted = Number($("attemptedInput").value);
  const correct = Number($("correctInput").value);

  if (!Number.isInteger(attempted) || attempted < 0 ||
      !Number.isInteger(correct) || correct < 0 || correct > attempted) {
    $("resultError").textContent = "Please enter valid whole numbers. Correct answers cannot exceed questions attempted.";
    return;
  }

  pendingSession.attempted = attempted;
  pendingSession.correct = correct;
  pendingSession.accuracy = attempted > 0 ? correct / attempted * 100 : null;
  history.unshift(pendingSession);
  saveHistory();
  pendingSession = null;
  $("completionModal").hidden = true;
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
  $("message").textContent = "Session saved successfully. Great work!";
  renderDashboard();
  renderHistory();
});

$("startBtn").addEventListener("click", startTimer);
$("pauseBtn").addEventListener("click", pauseTimer);
$("resetBtn").addEventListener("click", resetTimer);

// Storage and date helpers
function saveHistory() {
  localStorage.setItem("focusTickHistory", JSON.stringify(history));
}
function dateKey(date) {
  return date.getFullYear() + "-" +
    String(date.getMonth() + 1).padStart(2, "0") + "-" +
    String(date.getDate()).padStart(2, "0");
}
function sessionDate(session) {
  return new Date(session.date);
}
function sessionsForDay(sessions, key) {
  return sessions.filter(session => dateKey(sessionDate(session)) === key);
}
function sum(sessions, field) {
  return sessions.reduce((total, session) => total + (Number(session[field]) || 0), 0);
}
function accuracyFor(sessions) {
  const attempted = sum(sessions, "attempted");
  return attempted > 0 ? sum(sessions, "correct") / attempted * 100 : null;
}
function accuracyText(value) {
  return value === null ? "—" : value.toFixed(1) + "%";
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

// Daily target preferences and progress
function saveDailyTargets() {
  const minutes = Number($("targetMinutes").value);
  const questions = Number($("targetQuestions").value);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440 ||
      !Number.isInteger(questions) || questions < 1 || questions > 5000) {
    $("targetMessage").textContent = "Enter study minutes (1–1440) and questions (1–5000).";
    return;
  }
  dailyTargets = { minutes, questions };
  localStorage.setItem("focusTickTargets", JSON.stringify(dailyTargets));
  renderDashboard();
  $("targetMessage").textContent = "Daily targets saved!";
}
$("saveTargets").addEventListener("click", saveDailyTargets);

function updateTargetBar(barId, actual, target) {
  $(barId).style.width = Math.min(100, actual / target * 100) + "%";
}

function renderTargets(todaySessions) {
  const minutes = sum(todaySessions, "minutes");
  const questions = sum(todaySessions, "attempted");
  $("targetMinutes").value = dailyTargets.minutes;
  $("targetQuestions").value = dailyTargets.questions;
  $("studyTargetText").textContent = minutes + " / " + dailyTargets.minutes + " min";
  $("questionTargetText").textContent = questions + " / " + dailyTargets.questions;
  updateTargetBar("studyTargetBar", minutes, dailyTargets.minutes);
  updateTargetBar("questionTargetBar", questions, dailyTargets.questions);
  const completed = minutes >= dailyTargets.minutes && questions >= dailyTargets.questions;
  $("targetMessage").textContent = completed
    ? "🎉 Both daily targets achieved. Excellent work!"
    : "Keep going — " + Math.max(0, dailyTargets.minutes - minutes) +
      " study minutes and " + Math.max(0, dailyTargets.questions - questions) +
      " questions left to reach today's targets.";
}

// Weekly dashboard
function renderDashboard() {
  const now = new Date();
  const todayKey = dateKey(now);
  const todaySessions = sessionsForDay(history, todayKey);
  const weekStart = new Date(now);
  weekStart.setHours(0, 0, 0, 0);
  weekStart.setDate(now.getDate() - 6);
  const weekSessions = history.filter(session => {
    const date = sessionDate(session);
    return date >= weekStart && date <= now;
  });

  const todayMinutes = sum(todaySessions, "minutes");
  const weekMinutes = sum(weekSessions, "minutes");
  $("todayTime").textContent = formatMinutes(todayMinutes);
  $("weekTime").textContent = formatMinutes(weekMinutes);
  $("sessions").textContent = history.length;
  $("todayQuestions").textContent = sum(todaySessions, "attempted");
  $("overallAccuracy").textContent = accuracyText(accuracyFor(history));
  renderTargets(todaySessions);

  const days = [];
  for (let i = 6; i >= 0; i--) {
    const date = new Date(now);
    date.setHours(0, 0, 0, 0);
    date.setDate(now.getDate() - i);
    const key = dateKey(date);
    days.push({
      name: date.toLocaleDateString("en-IN", { weekday: "short" }),
      minutes: sum(sessionsForDay(history, key), "minutes")
    });
  }
  const maximum = Math.max(...days.map(day => day.minutes), 1);
  $("weeklyChart").innerHTML = days.map(day => `
    <div class="day-column">
      <small>${day.minutes}</small>
      <div class="bar" style="height:${Math.max(3, day.minutes / maximum * 125)}px"></div>
      <small>${day.name}</small>
    </div>`).join("");

  const subjects = ["Maths", "Reasoning", "English", "DI", "GK/GS"];
  $("subjectStats").innerHTML = subjects.map(subject => {
    const group = weekSessions.filter(session =>
      session.subject === subject || session.subject.startsWith(subject + " - "));
    const minutes = sum(group, "minutes");
    const percent = weekMinutes > 0 ? minutes / weekMinutes * 100 : 0;
    return `<div class="subject-row">
      <div class="subject-info"><span>${subject}</span><span>${formatMinutes(minutes)} · ${sum(group, "attempted")} questions</span></div>
      <div class="subject-track"><div class="subject-fill" style="width:${percent}%"></div></div>
    </div>`;
  }).join("");

  const categories = ["History", "Geography", "Polity", "Economics", "Static GK",
    "Current Affairs", "Physics", "Chemistry", "Biology", "Computer Science"];
  $("gkStats").innerHTML = categories.map(category => {
    const group = weekSessions.filter(session => session.subject === "GK/GS - " + category);
    const minutes = sum(group, "minutes");
    const percent = weekMinutes > 0 ? minutes / weekMinutes * 100 : 0;
    return `<div class="subject-row">
      <div class="subject-info"><span>${category}</span><span>${formatMinutes(minutes)} · ${sum(group, "attempted")} questions</span></div>
      <div class="subject-track"><div class="subject-fill" style="width:${percent}%"></div></div>
    </div>`;
  }).join("");

  renderMonthlyReport();
}

// Monthly report
function renderMonthlyReport() {
  const monthInput = $("reportMonth");
  if (!monthInput.value) {
    const now = new Date();
    monthInput.value = now.getFullYear() + "-" + String(now.getMonth() + 1).padStart(2, "0");
  }
  const [year, month] = monthInput.value.split("-").map(Number);
  const monthSessions = history.filter(session => {
    const date = sessionDate(session);
    return date.getFullYear() === year && date.getMonth() + 1 === month;
  });
  const totalMinutes = sum(monthSessions, "minutes");
  const attempted = sum(monthSessions, "attempted");
  $("monthStudy").textContent = formatMinutes(totalMinutes);
  $("monthQuestions").textContent = attempted;
  $("monthAccuracy").textContent = accuracyText(accuracyFor(monthSessions));
  $("monthSessions").textContent = monthSessions.length;

  const subjectNames = ["Maths", "Reasoning", "English", "DI", "GK/GS"];
  $("monthlySubjects").innerHTML = subjectNames.map(subject => {
    const group = monthSessions.filter(session =>
      session.subject === subject || session.subject.startsWith(subject + " - "));
    const tried = sum(group, "attempted");
    const correct = sum(group, "correct");
    const acc = tried > 0 ? correct / tried * 100 : null;
    return `<div class="report-row">
      <strong>${subject}</strong>
      <span>${formatMinutes(sum(group, "minutes"))}</span>
      <span>${tried} questions</span>
      <span>Accuracy: ${accuracyText(acc)}</span>
    </div>`;
  }).join("");

  const daysInMonth = new Date(year, month, 0).getDate();
  const dailyTotals = [];
  for (let day = 1; day <= daysInMonth; day++) {
    const date = new Date(year, month - 1, day);
    dailyTotals.push({
      day,
      minutes: sum(sessionsForDay(monthSessions, dateKey(date)), "minutes")
    });
  }
  const maxDay = Math.max(...dailyTotals.map(item => item.minutes), 1);
  $("monthlyDays").innerHTML = dailyTotals.map(item => `
    <div class="month-day" title="${item.day}: ${item.minutes} study minutes">
      <div class="month-bar" style="height:${Math.max(item.minutes ? 3 : 1, item.minutes / maxDay * 85)}px"></div>
      <small>${item.day}</small>
    </div>`).join("");

  $("monthlySummary").textContent = monthSessions.length
    ? `You completed ${monthSessions.length} sessions, studied for ${formatMinutes(totalMinutes)}, attempted ${attempted} questions and answered ${sum(monthSessions, "correct")} correctly this month.`
    : "No completed sessions recorded for this month yet.";
}
$("reportMonth").addEventListener("change", renderMonthlyReport);

// History list
function renderHistory() {
  if (history.length === 0) {
    $("history").innerHTML = "<p>No completed study sessions yet. Start studying!</p>";
    return;
  }
  $("history").innerHTML = history.slice(0, 150).map(session => {
    const attempted = Number(session.attempted) || 0;
    const correct = Number(session.correct) || 0;
    const accuracy = attempted > 0 ? (correct / attempted * 100).toFixed(1) + "%" : "—";
    return `<div class="history-item">
      <div>
        <strong>${escapeHTML(session.subject)}</strong><br>
        <small>${escapeHTML(session.mode)}</small><br>
        <small>${attempted} attempted · ${correct} correct · Accuracy ${accuracy}</small>
      </div>
      <div class="history-right">
        <strong>${Number(session.minutes) || 0} min</strong><br>
        <small>${sessionDate(session).toLocaleString("en-IN")}</small>
      </div>
    </div>`;
  }).join("");
}

$("clearHistory").addEventListener("click", () => {
  if (confirm("Are you sure you want to delete all study history? This also clears your reports and target progress.")) {
    history = [];
    saveHistory();
    renderDashboard();
    renderHistory();
    $("message").textContent = "Study history deleted.";
  }
});

// Initial app setup
$("targetMinutes").value = dailyTargets.minutes;
$("targetQuestions").value = dailyTargets.questions;
setDuration(30);
renderDashboard();
renderHistory();
