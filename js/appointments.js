(function () {
  const role = document.body.dataset.role;
  if (!requireRole(role)) {
    return;
  }

  const session = getSession();
  const storageKey = "appointments";
  const statusOptions = ["pending", "confirmed", "completed", "cancelled"];
  const staffStatusOptions = ["pending", "confirmed", "completed", "cancelled"];
  const message = document.getElementById("app-message");
  const appointmentList = document.getElementById("appointment-list");
  const dateInput = document.getElementById("appointment-date");
  let appointments;

  document.getElementById("account-name").textContent = session.username;
  document.getElementById("account-avatar").textContent = session.username.charAt(0);
  if (dateInput) {
    dateInput.min = getLocalDateString(new Date());
  }
  document.getElementById("logout").addEventListener("click", logout);

  try {
    const savedAppointments = localStorage.getItem(storageKey);
    appointments = savedAppointments ? JSON.parse(savedAppointments) : [];
    if (!Array.isArray(appointments)) {
      throw new Error("Saved appointment data is not a list.");
    }
  } catch (error) {
    appointments = [];
    showMessage("Appointment data could not be loaded. Clear the damaged appointment data and try again.", true);
    console.error("Unable to load appointments:", error);
  }

  function getLocalDateString(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return year + "-" + month + "-" + day;
  }

  function escapeHtml(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (character) {
      return {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
      }[character];
    });
  }

  function showMessage(text, isError) {
    message.textContent = text;
    message.className = "toast" + (isError ? " is-error" : " is-success");
  }

  function saveAppointments() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(appointments));
      return true;
    } catch (error) {
      showMessage("Your changes could not be saved in this browser.", true);
      console.error("Unable to save appointments:", error);
      return false;
    }
  }

  function visibleAppointments() {
    return role === "patient"
      ? appointments.filter(function (appointment) { return appointment.owner === session.username; })
      : appointments;
  }

  function formatDate(date) {
    const parsedDate = new Date(date + "T00:00:00");
    if (Number.isNaN(parsedDate.getTime())) {
      return "Invalid date";
    }
    return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(parsedDate);
  }

  function renderStats() {
    const stats = document.getElementById("stats");
    if (!stats) {
      return;
    }
    const today = getLocalDateString(new Date());
    stats.innerHTML = [
      statCard("Total appointments", appointments.length),
      statCard("Needs attention", appointments.filter(function (item) { return item.status === "pending"; }).length),
      statCard("Scheduled today", appointments.filter(function (item) {
        return item.date === today && item.status !== "cancelled";
      }).length)
    ].join("");
  }

  function statCard(label, value) {
    return '<article class="stat-card"><p class="stat-label">' + escapeHtml(label) +
      '</p><p class="stat-value">' + escapeHtml(value) + "</p></article>";
  }

  function renderAppointments() {
    const items = visibleAppointments().slice().sort(function (left, right) {
      return (left.date + left.time).localeCompare(right.date + right.time);
    });

    if (!items.length) {
      const emptyCopy = role === "patient"
        ? "Book an appointment to see it listed here."
        : "New bookings will appear here as patients schedule appointments.";
      appointmentList.innerHTML = '<div class="empty-state"><strong>No appointments yet</strong>' +
        escapeHtml(emptyCopy) + "</div>";
      renderStats();
      return;
    }

    const rows = items.map(function (appointment) {
      const ownerCell = role === "patient" ? "" :
        '<td><strong>' + escapeHtml(appointment.owner) + "</strong></td>";
      const actions = role === "patient"
        ? patientActions(appointment)
        : managementActions(appointment);

      return "<tr>" + ownerCell +
        '<td><strong>' + escapeHtml(appointment.service) + '</strong><small>' +
        escapeHtml(appointment.notes || "No notes") + "</small></td>" +
        '<td><strong>' + escapeHtml(formatDate(appointment.date)) + '</strong><small>' +
        escapeHtml(appointment.time) + "</small></td>" +
        '<td><span class="status status-' + escapeHtml(appointment.status) + '">' +
        escapeHtml(appointment.status) + "</span></td>" +
        "<td>" + actions + "</td></tr>";
    }).join("");

    const ownerHeading = role === "patient" ? "" : "<th>Patient</th>";
    appointmentList.innerHTML = '<div class="table-wrap"><table class="appointments-table"><thead><tr>' +
      ownerHeading + "<th>Appointment</th><th>Date &amp; time</th><th>Status</th><th>Actions</th>" +
      "</tr></thead><tbody>" + rows + "</tbody></table></div>";
    renderStats();
  }

  function patientActions(appointment) {
    if (appointment.owner !== session.username ||
        (appointment.status !== "pending" && appointment.status !== "confirmed")) {
      return '<span class="muted">—</span>';
    }
    return '<button class="button button-danger button-small" type="button" data-action="cancel" data-id="' +
      escapeHtml(appointment.id) + '">Cancel</button>';
  }

  function managementActions(appointment) {
    const options = (role === "admin" ? statusOptions : staffStatusOptions).map(function (status) {
      return '<option value="' + status + '"' + (appointment.status === status ? " selected" : "") + ">" +
        status.charAt(0).toUpperCase() + status.slice(1) + "</option>";
    }).join("");
    const removeButton = role === "admin"
      ? '<button class="button button-danger button-small" type="button" data-action="delete" data-id="' +
        escapeHtml(appointment.id) + '">Delete</button>'
      : "";
    return '<div class="table-actions"><select aria-label="Update appointment status" data-action="status" data-id="' +
      escapeHtml(appointment.id) + '">' + options + "</select>" + removeButton + "</div>";
  }

  const bookingForm = document.getElementById("booking-form");
  if (bookingForm) {
    bookingForm.addEventListener("submit", function (event) {
      event.preventDefault();
      const formData = new FormData(bookingForm);
      const appointmentDate = String(formData.get("date"));
      if (appointmentDate < getLocalDateString(new Date())) {
        showMessage("Choose today or a future date for your appointment.", true);
        return;
      }

      const appointment = {
        id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
        owner: session.username,
        service: String(formData.get("service")),
        date: appointmentDate,
        time: String(formData.get("time")),
        notes: String(formData.get("notes") || "").trim(),
        status: "pending"
      };
      appointments.push(appointment);
      if (saveAppointments()) {
        bookingForm.reset();
        dateInput.min = getLocalDateString(new Date());
        showMessage("Appointment requested. You can follow its status here.", false);
        renderAppointments();
      } else {
        appointments.pop();
      }
    });
  }

  appointmentList.addEventListener("click", function (event) {
    const button = event.target.closest("button[data-action]");
    if (!button) {
      return;
    }
    const appointment = appointments.find(function (item) { return item.id === button.dataset.id; });
    if (!appointment) {
      return;
    }

    if (button.dataset.action === "cancel" && role === "patient" &&
        appointment.owner === session.username &&
        (appointment.status === "pending" || appointment.status === "confirmed")) {
      appointment.status = "cancelled";
      if (saveAppointments()) {
        showMessage("Appointment cancelled.", false);
        renderAppointments();
      }
    }

    if (button.dataset.action === "delete" && role === "admin" &&
        window.confirm("Delete this appointment? This cannot be undone.")) {
      const originalAppointments = appointments;
      appointments = appointments.filter(function (item) { return item.id !== appointment.id; });
      if (saveAppointments()) {
        showMessage("Appointment deleted.", false);
        renderAppointments();
      } else {
        appointments = originalAppointments;
      }
    }
  });

  appointmentList.addEventListener("change", function (event) {
    const select = event.target.closest('select[data-action="status"]');
    if (!select || (role !== "admin" && role !== "staff")) {
      return;
    }

    const appointment = appointments.find(function (item) { return item.id === select.dataset.id; });
    const allowedStatuses = role === "admin" ? statusOptions : staffStatusOptions;
    if (!appointment || !allowedStatuses.includes(select.value)) {
      renderAppointments();
      return;
    }
    const previousStatus = appointment.status;
    appointment.status = select.value;
    if (saveAppointments()) {
      showMessage("Appointment status updated.", false);
      renderAppointments();
    } else {
      appointment.status = previousStatus;
      renderAppointments();
    }
  });

  renderAppointments();
})();
