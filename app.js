(function () {
  "use strict";

  var API_BASE = "https://typxkuwqneesjtphbpvc.supabase.co/functions/v1/public-attendance";
  var SUCCESS_BN = "আপনার রেজাল্ট সাবমিট হয়েছে";
  var TOKEN_REGEX = /^[A-Za-z0-9_-]{16,128}$/;
  var UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  // Strips accidental formatting whitespace (ASCII, Unicode spaces, zero-width chars, soft hyphen, BOM)
  // WITHOUT altering or removing any invalid visible characters so corrupted tokens remain rejected.
  var TOKEN_WHITESPACE_REGEX =
    /[\s\u00A0\u00AD\u034F\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F\u2060\u3000\uFEFF]+/g;
  var CONTROL_OR_WHITESPACE_REGEX =
    /[\s\u0000-\u001F\u007F\u00A0\u00AD\u034F\u1680\u180E\u2000-\u200F\u2028-\u202F\u205F\u2060\u3000\uFEFF]/;

  function normalizeLinkToken(raw) {
    if (typeof raw !== "string") return "";
    return raw.replace(TOKEN_WHITESPACE_REGEX, "");
  }

  function extractAndValidateToken(searchString) {
    if (typeof searchString !== "string" || !searchString) {
      return { valid: false, token: "", changed: false, error: "No valid attendance token was provided." };
    }
    var params = new URLSearchParams(searchString);
    var rawToken = params.get("token");
    if (typeof rawToken !== "string" || !rawToken) {
      return { valid: false, token: "", changed: false, error: "No valid attendance token was provided." };
    }
    // URLSearchParams turns '+' into space; strip only formatting/invisible whitespace.
    var clean = normalizeLinkToken(rawToken);
    if (!clean) {
      return { valid: false, token: "", changed: true, error: "Attendance token is empty." };
    }
    if (clean.length < 16) {
      return {
        valid: false,
        token: "",
        changed: clean !== rawToken,
        error: "Attendance link token appears incomplete or truncated.",
      };
    }
    if (clean.length > 128) {
      return {
        valid: false,
        token: "",
        changed: clean !== rawToken,
        error: "Attendance link token is invalid.",
      };
    }
    if (!TOKEN_REGEX.test(clean)) {
      return {
        valid: false,
        token: "",
        changed: clean !== rawToken,
        error: "Attendance link token contains invalid characters.",
      };
    }
    return { valid: true, token: clean, changed: clean !== rawToken, error: null };
  }

  function isSafeHttpsUrl(raw) {
    var trimmed = typeof raw === "string" ? raw.trim() : "";
    if (!trimmed || CONTROL_OR_WHITESPACE_REGEX.test(trimmed)) return "";
    try {
      var parsed = new URL(trimmed);
      if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) {
        return "";
      }
      return parsed.href;
    } catch (_err) {
      return "";
    }
  }

  var companyHeader = document.getElementById("company_header");
  var logoBadge = document.getElementById("logo_badge");
  var companyNameEl = document.getElementById("company_name");
  var watermarkEl = document.getElementById("watermark");

  var loadingPanel = document.getElementById("loading_panel");
  var unavailablePanel = document.getElementById("unavailable_panel");
  var unavailableTitle = document.getElementById("unavailable_title");
  var unavailableMeta = document.getElementById("unavailable_meta");
  var unavailableReason = document.getElementById("unavailable_reason");

  var step1Panel = document.getElementById("step1_panel");
  var step1Meta = document.getElementById("step1_meta");
  var idInput = document.getElementById("student_id_input");
  var confirmBtn = document.getElementById("confirm_btn");
  var step1Err = document.getElementById("step1_error");

  var step2Form = document.getElementById("step2_form");
  var step2Meta = document.getElementById("step2_meta");
  var step2Err = document.getElementById("step2_error");
  var submitBtn = document.getElementById("submit_btn");
  var changeIdBtn = document.getElementById("change_id_btn");

  var hiddenStudentId = document.getElementById("hidden_student_id");
  var hiddenLeaderId = document.getElementById("hidden_team_leader_id");
  var hiddenTrainerId = document.getElementById("hidden_trainer_id");

  var roCompany = document.getElementById("ro_company");
  var roName = document.getElementById("ro_student_name");
  var roId = document.getElementById("ro_student_id");
  var roClass = document.getElementById("ro_class_number");
  var roLeader = document.getElementById("ro_leader_name");
  var roTrainer = document.getElementById("ro_trainer_name");
  var leaderSelect = document.getElementById("leader_select");
  var trainerSelect = document.getElementById("trainer_select");
  var leaderLockNote = document.getElementById("leader_lock_note");
  var trainerLockNote = document.getElementById("trainer_lock_note");

  var successPanel = document.getElementById("success_panel");
  var successMessage = document.getElementById("success_message");

  var state = {
    token: "",
    displayCompany: "AVENTRO",
    companyLogoUrl: "",
    linkClassNumber: "",
    lockLeader: false,
    lockTrainer: false,
    preLeaderId: "",
    preLeaderName: "",
    preTrainerId: "",
    preTrainerName: "",
    allLeaders: [],
    allTrainers: [],
    isSubmitting: false,
    isVerifying: false,
  };

  function show(el) {
    if (el) el.classList.remove("hidden");
  }

  function hide(el) {
    if (el) el.classList.add("hidden");
  }

  function showErr(el, msg) {
    el.textContent = msg;
    show(el);
  }

  function hideErr(el) {
    el.textContent = "";
    hide(el);
  }

  function renderMonogramBadge(display) {
    logoBadge.replaceChildren();
    var span = document.createElement("span");
    span.className = "logo-monogram";
    span.textContent = display.slice(0, 2).toUpperCase();
    logoBadge.appendChild(span);
  }

  function renderTextWatermark(display) {
    watermarkEl.replaceChildren();
    var div = document.createElement("div");
    div.className = "watermark-text";
    div.textContent = display;
    watermarkEl.appendChild(div);
  }

  function renderBranding(name, logoUrl) {
    var display = (typeof name === "string" && name.trim()) ? name.trim() : "AVENTRO";
    var safeLogo = isSafeHttpsUrl(logoUrl);

    companyNameEl.textContent = display;

    logoBadge.replaceChildren();
    if (safeLogo) {
      var img = document.createElement("img");
      img.setAttribute("src", safeLogo);
      img.setAttribute("alt", display + " logo");
      img.setAttribute("referrerpolicy", "no-referrer");
      img.addEventListener("error", function () {
        renderMonogramBadge(display);
      });
      logoBadge.appendChild(img);
    } else {
      renderMonogramBadge(display);
    }

    watermarkEl.replaceChildren();
    if (safeLogo) {
      var wmImg = document.createElement("img");
      wmImg.setAttribute("src", safeLogo);
      wmImg.setAttribute("alt", "");
      wmImg.setAttribute("referrerpolicy", "no-referrer");
      wmImg.addEventListener("error", function () {
        renderTextWatermark(display);
      });
      watermarkEl.appendChild(wmImg);
    } else {
      renderTextWatermark(display);
    }

    show(companyHeader);
  }

  function showUnavailable(pageTitle, heading, reason, metaText, showBrand) {
    document.title = pageTitle;
    hide(loadingPanel);
    hide(step1Panel);
    hide(step2Form);
    hide(successPanel);

    if (showBrand) {
      renderBranding(state.displayCompany, state.companyLogoUrl);
    } else {
      renderBranding("AVENTRO", "");
    }

    unavailableTitle.textContent = heading;
    if (metaText) {
      unavailableMeta.textContent = metaText;
      show(unavailableMeta);
    } else {
      unavailableMeta.textContent = "";
      hide(unavailableMeta);
    }
    unavailableReason.textContent = reason;
    show(unavailablePanel);
  }

  function showSuccessOnly() {
    document.title = "Attendance Submitted";
    hide(companyHeader);
    watermarkEl.replaceChildren();
    hide(loadingPanel);
    hide(unavailablePanel);
    hide(step1Panel);
    hide(step2Form);
    successMessage.textContent = SUCCESS_BN;
    show(successPanel);
  }

  function populateLeaders() {
    leaderSelect.replaceChildren();
    var ph = document.createElement("option");
    ph.value = "";
    ph.textContent = "Select Team Leader";
    leaderSelect.appendChild(ph);

    state.allLeaders.forEach(function (leader) {
      if (!leader || typeof leader.id !== "string" || !leader.id.trim()) return;
      var opt = document.createElement("option");
      opt.value = leader.id.trim();
      opt.textContent = typeof leader.full_name === "string" ? leader.full_name : "Team Leader";
      leaderSelect.appendChild(opt);
    });
  }

  function populateTrainers(leaderId) {
    trainerSelect.replaceChildren();
    var ph = document.createElement("option");
    ph.value = "";
    if (!leaderId) {
      ph.textContent = "Select Team Leader first";
      trainerSelect.appendChild(ph);
      trainerSelect.disabled = true;
      return;
    }
    ph.textContent = "Select Trainer";
    trainerSelect.appendChild(ph);

    var matching = state.allTrainers.filter(function (trainer) {
      return trainer &&
        typeof trainer.id === "string" &&
        trainer.id.trim() &&
        trainer.team_leader_id === leaderId;
    });

    matching.forEach(function (trainer) {
      var opt = document.createElement("option");
      opt.value = trainer.id.trim();
      opt.textContent = typeof trainer.full_name === "string" ? trainer.full_name : "Trainer";
      trainerSelect.appendChild(opt);
    });

    trainerSelect.disabled = matching.length === 0;
  }

  function configureAssignmentFields(lookupData) {
    var hasStudentAssignment = lookupData.has_assignment === true;
    var assignedLeaderId = typeof lookupData.assigned_team_leader_id === "string"
      ? lookupData.assigned_team_leader_id.trim()
      : "";
    var assignedLeaderName = typeof lookupData.assigned_team_leader_name === "string"
      ? lookupData.assigned_team_leader_name
      : "";
    var assignedTrainerId = typeof lookupData.assigned_trainer_id === "string"
      ? lookupData.assigned_trainer_id.trim()
      : "";
    var assignedTrainerName = typeof lookupData.assigned_trainer_name === "string"
      ? lookupData.assigned_trainer_name
      : "";

    var leaderIsLocked = state.lockLeader || (hasStudentAssignment && !!assignedLeaderId);
    var trainerIsLocked = state.lockTrainer || (hasStudentAssignment && !!assignedTrainerId);

    hiddenLeaderId.value = "";
    hiddenTrainerId.value = "";

    if (leaderIsLocked) {
      var lid = state.lockLeader ? state.preLeaderId : assignedLeaderId;
      var lname = state.lockLeader ? state.preLeaderName : assignedLeaderName;
      hiddenLeaderId.value = lid;
      roLeader.value = lname || "Assigned Team Leader";
      show(roLeader);
      hide(leaderSelect);
      show(leaderLockNote);
    } else {
      populateLeaders();
      hide(roLeader);
      show(leaderSelect);
      hide(leaderLockNote);
    }

    if (trainerIsLocked) {
      var tid = state.lockTrainer ? state.preTrainerId : assignedTrainerId;
      var tname = state.lockTrainer ? state.preTrainerName : assignedTrainerName;
      hiddenTrainerId.value = tid;
      roTrainer.value = tname || "Assigned Trainer";
      show(roTrainer);
      hide(trainerSelect);
      show(trainerLockNote);
    } else {
      hide(roTrainer);
      show(trainerSelect);
      hide(trainerLockNote);
      populateTrainers(leaderIsLocked ? hiddenLeaderId.value : "");
    }
  }

  function readJsonResponse(response) {
    return response.text().then(function (text) {
      if (!text) return {};
      try {
        var parsed = JSON.parse(text);
        return (parsed && typeof parsed === "object" && !Array.isArray(parsed)) ? parsed : {};
      } catch (_err) {
        return {};
      }
    });
  }

  function verifyStudentId() {
    if (state.isVerifying) return;
    hideErr(step1Err);
    hideErr(step2Err);

    var sid = (idInput.value || "").trim();
    if (!sid) {
      showErr(step1Err, "Please enter your Student ID.");
      return;
    }
    if (sid.length > 20) {
      showErr(step1Err, "Student ID cannot exceed 20 characters.");
      return;
    }

    state.isVerifying = true;
    confirmBtn.disabled = true;
    confirmBtn.textContent = "VERIFYING...";

    var url = API_BASE +
      "?token=" + encodeURIComponent(state.token) +
      "&action=lookup&student_id=" + encodeURIComponent(sid);

    fetch(url, { method: "GET", cache: "no-store" })
      .then(function (response) {
        return readJsonResponse(response).then(function (data) {
          return { ok: response.ok, status: response.status, data: data };
        });
      })
      .then(function (res) {
        var d = res.data || {};
        if (!res.ok || !d.student_name) {
          showErr(step1Err, typeof d.error === "string" && d.error ? d.error : "Student ID could not be verified.");
          return;
        }
        if (d.already_submitted === true) {
          showErr(step1Err, "Attendance has already been submitted for this Student ID on this link.");
          return;
        }

        var resolvedCompany = (typeof d.company_name === "string" && d.company_name.trim())
          ? d.company_name.trim()
          : state.displayCompany;
        var resolvedLogo = isSafeHttpsUrl(d.company_logo_url) || state.companyLogoUrl;
        if (resolvedCompany !== state.displayCompany || resolvedLogo !== state.companyLogoUrl) {
          state.displayCompany = resolvedCompany;
          state.companyLogoUrl = resolvedLogo;
          renderBranding(state.displayCompany, state.companyLogoUrl);
        }

        hiddenStudentId.value = (typeof d.student_id === "string" && d.student_id.trim()) ? d.student_id.trim() : sid;
        roCompany.value = resolvedCompany;
        roName.value = String(d.student_name);
        roId.value = hiddenStudentId.value;
        roClass.value = (typeof d.class_number === "string" && d.class_number.trim())
          ? d.class_number.trim()
          : state.linkClassNumber;

        configureAssignmentFields(d);
        hide(step1Panel);
        show(step2Form);
      })
      .catch(function () {
        showErr(step1Err, "Unable to verify Student ID right now. Please try again.");
      })
      .finally(function () {
        state.isVerifying = false;
        confirmBtn.disabled = false;
        confirmBtn.textContent = "CONFIRM";
      });
  }

  function submitAttendance(ev) {
    ev.preventDefault();
    if (state.isSubmitting) return;
    hideErr(step2Err);

    var studentId = (hiddenStudentId.value || "").trim();
    var leaderId = (hiddenLeaderId.value || "").trim();
    var trainerId = (hiddenTrainerId.value || "").trim();

    if (!studentId || studentId.length > 20) {
      showErr(step2Err, "Please verify your Student ID first.");
      return;
    }
    if (!leaderId) {
      showErr(step2Err, "Please select a TEAM LEADER first.");
      return;
    }
    if (!UUID_REGEX.test(leaderId)) {
      showErr(step2Err, "Invalid Team Leader selection.");
      return;
    }
    if (!trainerId) {
      showErr(step2Err, "Please select a TRAINER.");
      return;
    }
    if (!UUID_REGEX.test(trainerId)) {
      showErr(step2Err, "Invalid Trainer selection.");
      return;
    }

    state.isSubmitting = true;
    submitBtn.disabled = true;
    submitBtn.textContent = "SUBMITTING...";
    changeIdBtn.disabled = true;

    fetch(API_BASE, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      cache: "no-store",
      body: JSON.stringify({
        token: state.token,
        student_id: studentId,
        team_leader_id: leaderId,
        trainer_id: trainerId,
      }),
    })
      .then(function (response) {
        return readJsonResponse(response).then(function (data) {
          return { ok: response.ok, status: response.status, data: data };
        });
      })
      .then(function (res) {
        var d = res.data || {};
        if (res.ok && d.submitted === true) {
          showSuccessOnly();
          return;
        }
        showErr(step2Err, typeof d.error === "string" && d.error ? d.error : "Unable to submit attendance right now.");
      })
      .catch(function () {
        showErr(step2Err, "Unable to submit attendance right now. Please try again.");
      })
      .finally(function () {
        state.isSubmitting = false;
        submitBtn.disabled = false;
        submitBtn.textContent = "SUBMIT";
        changeIdBtn.disabled = false;
      });
  }

  function loadFormMeta(token) {
    var url = API_BASE + "?token=" + encodeURIComponent(token) + "&action=meta";

    fetch(url, { method: "GET", cache: "no-store" })
      .then(function (response) {
        return readJsonResponse(response).then(function (data) {
          return { ok: response.ok, status: response.status, data: data };
        });
      })
      .then(function (res) {
        var meta = res.data || {};
        if (!res.ok) {
          var errMsg = typeof meta.error === "string" && meta.error
            ? meta.error
            : "This attendance link is unavailable.";
          showUnavailable("Link Unavailable", "Attendance Link Unavailable", errMsg, "", false);
          return;
        }

        var classNumber = typeof meta.class_number === "string" ? meta.class_number : String(meta.class_number || "");
        var linkDate = typeof meta.link_date === "string" ? meta.link_date : "";
        var weekday = typeof meta.weekday === "string" ? meta.weekday : "";
        var status = typeof meta.status === "string" && meta.status.trim() ? meta.status.trim() : "CLOSED";
        var companyName = typeof meta.company_name === "string" ? meta.company_name.trim() : "";
        var companyLogoUrl = isSafeHttpsUrl(meta.company_logo_url);
        var configError = typeof meta.config_error === "string" ? meta.config_error.trim() : "";
        var isSubmittable = meta.is_submittable === true;
        var lockLeader = meta.lock_team_leader === true;
        var lockTrainer = meta.lock_trainer === true;
        var preLeaderId = typeof meta.preselected_team_leader_id === "string" ? meta.preselected_team_leader_id.trim() : "";
        var preLeaderName = typeof meta.preselected_team_leader_name === "string" ? meta.preselected_team_leader_name : "";
        var preTrainerId = typeof meta.preselected_trainer_id === "string" ? meta.preselected_trainer_id.trim() : "";
        var preTrainerName = typeof meta.preselected_trainer_name === "string" ? meta.preselected_trainer_name : "";

        state.displayCompany = companyName || "AVENTRO";
        state.companyLogoUrl = companyLogoUrl;
        state.linkClassNumber = classNumber;
        state.lockLeader = lockLeader;
        state.lockTrainer = lockTrainer;
        state.preLeaderId = preLeaderId;
        state.preLeaderName = preLeaderName;
        state.preTrainerId = preTrainerId;
        state.preTrainerName = preTrainerName;
        state.allLeaders = Array.isArray(meta.team_leaders) ? meta.team_leaders : [];
        state.allTrainers = Array.isArray(meta.trainers) ? meta.trainers : [];

        var hasInvalidLockedConfig = (lockLeader && !preLeaderId) || (lockTrainer && !preTrainerId);
        var dateLine = linkDate && weekday ? (linkDate + " \u2022 " + weekday) : (linkDate || weekday);

        if (!isSubmittable || hasInvalidLockedConfig) {
          var reason = configError || (
            hasInvalidLockedConfig
              ? "This attendance link is no longer valid because a locked assignment is unavailable."
              : ("This attendance link is currently " + status.toLowerCase() + " and cannot accept submissions.")
          );
          var metaLine = "Class " + classNumber + (dateLine ? (" \u2022 " + dateLine) : "");
          showUnavailable(
            "Attendance Unavailable",
            "Attendance Link " + (hasInvalidLockedConfig ? "INVALID" : status),
            reason,
            metaLine,
            true
          );
          return;
        }

        document.title = state.displayCompany + " Attendance";
        renderBranding(state.displayCompany, state.companyLogoUrl);
        step1Meta.textContent = dateLine;
        step2Meta.textContent = dateLine;
        roCompany.value = state.displayCompany;
        roClass.value = classNumber;

        hide(loadingPanel);
        hide(unavailablePanel);
        hide(step2Form);
        hide(successPanel);
        show(step1Panel);
        idInput.focus();
      })
      .catch(function () {
        showUnavailable(
          "Link Unavailable",
          "Unable to Load Form",
          "Unable to connect to the attendance service right now. Please check your connection and try again.",
          "",
          false
        );
      });
  }

  function wireEvents() {
    leaderSelect.addEventListener("change", function () {
      hiddenLeaderId.value = leaderSelect.value || "";
      hiddenTrainerId.value = "";
      populateTrainers(leaderSelect.value || "");
    });

    trainerSelect.addEventListener("change", function () {
      hiddenTrainerId.value = trainerSelect.value || "";
    });

    confirmBtn.addEventListener("click", verifyStudentId);
    idInput.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter") {
        ev.preventDefault();
        verifyStudentId();
      }
    });

    changeIdBtn.addEventListener("click", function () {
      hideErr(step2Err);
      hiddenStudentId.value = "";
      hiddenLeaderId.value = "";
      hiddenTrainerId.value = "";
      roName.value = "";
      roId.value = "";
      hide(step2Form);
      show(step1Panel);
      idInput.focus();
    });

    step2Form.addEventListener("submit", submitAttendance);
  }

  function init() {
    wireEvents();
    var check = extractAndValidateToken(window.location.search);
    if (!check.valid) {
      showUnavailable(
        "Invalid Link",
        "Invalid Attendance Link",
        check.error || "No valid attendance token was provided.",
        "",
        false
      );
      return;
    }

    if (check.changed && window.history && typeof window.history.replaceState === "function") {
      try {
        window.history.replaceState(
          null,
          "",
          window.location.pathname + "?token=" + encodeURIComponent(check.token)
        );
      } catch (_err) {
        // Ignore history restrictions in embedded frames.
      }
    }

    state.token = check.token;
    loadFormMeta(check.token);
  }

  init();
})();
