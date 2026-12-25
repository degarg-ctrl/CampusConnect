const TOKEN_KEY = "campusconnect_access_token";
const RAW_API_URL = (import.meta.env.VITE_API_URL || "http://localhost:8000")
  .trim()
  .replace(/\/+$/, "");
const API_BASE = RAW_API_URL.endsWith("/api/v1")
  ? RAW_API_URL
  : `${RAW_API_URL}/api/v1`;

export function getStoredToken() {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) {
    window.localStorage.setItem(TOKEN_KEY, token);
  } else {
    window.localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

function formatErrorMessage(data, status) {
  if (data && typeof data === "object") {
    if (typeof data.detail === "string") {
      return data.detail;
    }
    if (Array.isArray(data.detail) && data.detail.length > 0) {
      return data.detail
        .map((item) => {
          if (typeof item === "string") return item;
          const loc = Array.isArray(item?.loc)
            ? item.loc.filter((part) => part !== "body" && part !== "query").join(".")
            : "";
          const msg = item?.msg || "Invalid input.";
          return loc ? `${loc}: ${msg}` : msg;
        })
        .join(" ");
    }
    if (typeof data.message === "string") {
      return data.message;
    }
  }
  return `Request failed with status ${status}`;
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});

  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const isFormData = options.body instanceof FormData;
  if (options.body && !isFormData && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get("content-type") || "";
  const data = contentType.includes("application/json")
    ? await response.json()
    : await response.text();

  if (!response.ok) {
    throw new ApiError(formatErrorMessage(data, response.status), response.status, data);
  }

  return data;
}

export const authApi = {
  login(email, password) {
    return apiRequest("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
  },
  me() {
    return apiRequest("/auth/me", {
      method: "GET",
    });
  },
  updateProfile(payload) {
    return apiRequest("/auth/me", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};

export const eventsApi = {
  list({ search = "", category = "", includeCancelled = false, mineOnly = false } = {}) {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (category.trim()) params.set("category", category.trim());
    if (includeCancelled) params.set("include_cancelled", "true");
    if (mineOnly) params.set("mine_only", "true");
    const query = params.toString();
    return apiRequest(query ? `/events?${query}` : "/events", { method: "GET" });
  },
  get(eventId) {
    return apiRequest(`/events/${eventId}`, { method: "GET" });
  },
  create(payload) {
    return apiRequest("/events", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  update(eventId, payload) {
    return apiRequest(`/events/${eventId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
  register(eventId) {
    return apiRequest(`/events/${eventId}/register`, {
      method: "POST",
    });
  },
  unregister(eventId) {
    return apiRequest(`/events/${eventId}/register`, {
      method: "DELETE",
    });
  },
  participants(eventId) {
    return apiRequest(`/events/${eventId}/participants`, {
      method: "GET",
    });
  },
};

export const applicationsApi = {
  submit(formData) {
    return apiRequest("/applications", {
      method: "POST",
      body: formData,
    });
  },
  myApplications({ appType = "", status = "" } = {}) {
    const params = new URLSearchParams();
    if (appType) params.set("app_type", appType);
    if (status) params.set("status", status);
    const query = params.toString();
    return apiRequest(query ? `/applications/me?${query}` : "/applications/me", {
      method: "GET",
    });
  },
  facultyQueue({ appType = "", status = "" } = {}) {
    const params = new URLSearchParams();
    if (appType) params.set("app_type", appType);
    if (status) params.set("status", status);
    const query = params.toString();
    return apiRequest(
      query ? `/applications/faculty-queue?${query}` : "/applications/faculty-queue",
      { method: "GET" }
    );
  },
  advisees() {
    return apiRequest("/applications/advisees", { method: "GET" });
  },
  get(appId) {
    return apiRequest(`/applications/${appId}`, { method: "GET" });
  },
  decide(appId, { decision, remark = "" }) {
    return apiRequest(`/applications/${appId}/decision`, {
      method: "POST",
      body: JSON.stringify({ decision, remark }),
    });
  },
  async fetchProofBlob(appId) {
    const token = getStoredToken();
    const headers = new Headers();
    if (token) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const response = await fetch(`${API_BASE}/applications/${appId}/proof`, {
      method: "GET",
      headers,
    });

    if (!response.ok) {
      const contentType = response.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await response.json()
        : await response.text();
      throw new ApiError(formatErrorMessage(data, response.status), response.status, data);
    }

    const blob = await response.blob();
    const disposition = response.headers.get("content-disposition") || "";
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match ? match[1] : `proof-${appId}.pdf`;
    return { blob, filename };
  },
};

export const verifyApi = {
  getByToken(token) {
    return apiRequest(`/verify/${encodeURIComponent(token.trim())}`, {
      method: "GET",
    });
  },
};

export const dashboardApi = {
  overview() {
    return apiRequest("/dashboard/overview", {
      method: "GET",
    });
  },
};

export const notificationsApi = {
  list(limit = 20) {
    return apiRequest(`/notifications?limit=${limit}`, {
      method: "GET",
    });
  },
  markRead(notificationId) {
    return apiRequest(`/notifications/${notificationId}/read`, {
      method: "POST",
    });
  },
  markAllRead() {
    return apiRequest("/notifications/read-all", {
      method: "POST",
    });
  },
};

export const adminApi = {
  summary() {
    return apiRequest("/admin/summary", {
      method: "GET",
    });
  },
  auditLogs({ action = "", targetType = "", limit = 100 } = {}) {
    const params = new URLSearchParams();
    if (action.trim()) params.set("action", action.trim());
    if (targetType.trim()) params.set("target_type", targetType.trim());
    params.set("limit", String(limit));
    return apiRequest(`/admin/audit-logs?${params.toString()}`, {
      method: "GET",
    });
  },
  users(role = "") {
    const query = role ? `?role=${encodeURIComponent(role)}` : "";
    return apiRequest(`/admin/users${query}`, {
      method: "GET",
    });
  },
  createUser(payload) {
    return apiRequest("/admin/users", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },
  updateUser(userId, payload) {
    return apiRequest(`/admin/users/${userId}`, {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
  },
};
