const express = require('express');
const cors = require('cors');
const connectDB = require('./config/db');
require('dotenv').config();

const cron = require("node-cron");
const User = require('./models/User');
const Employer = require('./models/Employer');

const app = express();

/* -------------------- CORS FIX -------------------- */

const defaultOrigins = [
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  "https://pixel-ui-six.vercel.app",
  "https://jobportalf.vercel.app"
];

const extra = (process.env.ALLOWED_ORIGINS || "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const allowedOrigins = [...new Set([...defaultOrigins, ...extra])];

app.use(cors({
  origin: function(origin, callback) {

    // allow requests with no origin (mobile apps / postman)
    if (!origin) return callback(null, true);

    if (allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    // Do not pass Error — that becomes an unhandled middleware error (500) in Express 5
    return callback(null, false);
  },
  credentials: true,
  methods: ["GET","POST","PUT","DELETE","OPTIONS"],
  allowedHeaders: ["Content-Type","Authorization"]
}));

/* -------------------- BODY PARSER -------------------- */

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

/* -------------------- ROUTES -------------------- */

app.use('/api/auth', require('./routes/authRoute'));
app.use('/api/jobs', require('./routes/jobRoute'));
app.use('/api/user', require('./routes/userRoute'));
app.use('/api/admin', require('./routes/adminRoute'));
app.use('/api/premium', require('./routes/premiumRoute'));
app.use('/api/inform', require('./routes/informRoute'));

app.get('/', (req, res) => {
  res.send('Hello backend is working!');
});

/* -------------------- Errors (JSON body parse, etc.) -------------------- */

app.use((err, req, res, next) => {
  if (err instanceof SyntaxError && /json/i.test(String(err.message))) {
    return res
      .status(400)
      .json({ status: false, msg: "Invalid JSON in request body" });
  }
  console.error("Unhandled error:", err);
  return res.status(500).json({ status: false, msg: "Server error" });
});

/* -------------------- SERVER -------------------- */

const PORT = process.env.PORT || 8080;

if (!process.env.JWT_ACCESS_SECRET || !process.env.JWT_REFRESH_SECRET) {
  console.error("Missing JWT_ACCESS_SECRET or JWT_REFRESH_SECRET in .env — auth will fail.");
  process.exit(1);
}

connectDB().then(() => {

  cron.schedule("* * * * *", async () => {
    try {
      const now = new Date();

      await User.updateMany(
        { status: "suspended", suspendedUntil: { $lte: now } },
        { status: "active", suspendedUntil: null, suspensionReason: null }
      );

      await Employer.updateMany(
        { status: "suspended", suspendedUntil: { $lte: now } },
        { status: "active", suspendedUntil: null, suspensionReason: null }
      );

    } catch (error) {
      console.error("Cron job error:", error.message);
    }
  });

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });

});
