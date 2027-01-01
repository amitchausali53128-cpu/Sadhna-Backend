const test = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");

const User = require("../models/User");
const googleAuthService = require("../services/googleAuthService");
const userRouter = require("../controllers/userController");

function getRouteHandler(method, path) {
  const layer = userRouter.stack.find(
    (item) =>
      item.route &&
      item.route.path === path &&
      item.route.methods[method.toLowerCase()]
  );
  assert.ok(layer, `Expected route ${method.toUpperCase()} ${path}`);
  return layer.route.stack[layer.route.stack.length - 1].handle;
}

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
}

test("POST /google creates a new student account and returns JWT", async () => {
  process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
  process.env.JWT_SECRET = "test-jwt-secret";

  const origVerify = googleAuthService.verifyGoogleIdToken;
  const origFindOne = User.findOne;
  const origSave = User.prototype.save;

  let savedUser = null;
  googleAuthService.verifyGoogleIdToken = async () => ({
    googleId: "google-sub-123",
    email: "devotee@example.com",
    name: "Radha Das",
    avatar: "https://example.com/avatar.png",
  });
  User.findOne = async () => null;
  User.prototype.save = async function () {
    savedUser = this;
    return this;
  };

  try {
    const handler = getRouteHandler("post", "/google");
    const res = createMockRes();
    await handler({ body: { credential: "valid-id-token" } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(savedUser.email, "devotee@example.com");
    assert.equal(savedUser.googleId, "google-sub-123");
    assert.equal(savedUser.authProvider, "google");
    assert.equal(savedUser.role, "student");
    assert.equal(res.body.user.email, "devotee@example.com");
    assert.equal(res.body.user.avatar, "https://example.com/avatar.png");

    const decoded = jwt.verify(res.body.token, "test-jwt-secret");
    assert.equal(decoded.role, "student");
    assert.equal(decoded.exp - decoded.iat, 7 * 24 * 60 * 60);
  } finally {
    googleAuthService.verifyGoogleIdToken = origVerify;
    User.findOne = origFindOne;
    User.prototype.save = origSave;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.JWT_SECRET;
  }
});

test("POST /google links an existing local user by verified email", async () => {
  process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
  process.env.JWT_SECRET = "test-jwt-secret";

  const origVerify = googleAuthService.verifyGoogleIdToken;
  const origFindOne = User.findOne;

  let saved = false;
  const existingUser = {
    _id: "507f1f77bcf86cd799439011",
    name: "Existing Devotee",
    email: "existing@example.com",
    role: "admin",
    googleId: null,
    avatar: null,
    save: async () => {
      saved = true;
    },
  };

  googleAuthService.verifyGoogleIdToken = async () => ({
    googleId: "google-sub-999",
    email: "existing@example.com",
    name: "Existing Devotee",
    avatar: "https://example.com/pic.png",
  });
  User.findOne = async (query) => {
    if (query.email === "existing@example.com") return existingUser;
    return null;
  };

  try {
    const handler = getRouteHandler("post", "/google");
    const res = createMockRes();
    await handler({ body: { credential: "valid-id-token" } }, res);

    assert.equal(res.statusCode, 200);
    assert.equal(saved, true);
    assert.equal(existingUser.googleId, "google-sub-999");
    assert.equal(res.body.user.role, "admin");
  } finally {
    googleAuthService.verifyGoogleIdToken = origVerify;
    User.findOne = origFindOne;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.JWT_SECRET;
  }
});

test("POST /login gives clear message when Google-only account tries password login", async () => {
  const origFindOne = User.findOne;
  User.findOne = async () => ({
    _id: "507f1f77bcf86cd799439012",
    email: "googleonly@example.com",
    password: null,
    role: "student",
  });

  try {
    const handler = getRouteHandler("post", "/login");
    const res = createMockRes();
    await handler(
      { body: { email: "googleonly@example.com", password: "secret" } },
      res
    );
    assert.equal(res.statusCode, 400);
    assert.match(res.body.message, /Google Sign-In/i);
  } finally {
    User.findOne = origFindOne;
  }
});

test("POST /google returns 401 when Google token verification fails", async () => {
  process.env.GOOGLE_CLIENT_ID = "test-client-id.apps.googleusercontent.com";
  const origVerify = googleAuthService.verifyGoogleIdToken;
  googleAuthService.verifyGoogleIdToken = async () => {
    throw new Error("Token used too late");
  };

  try {
    const handler = getRouteHandler("post", "/google");
    const res = createMockRes();
    await handler({ body: { credential: "bad-token" } }, res);
    assert.equal(res.statusCode, 401);
  } finally {
    googleAuthService.verifyGoogleIdToken = origVerify;
    delete process.env.GOOGLE_CLIENT_ID;
  }
});
