const jwt = require("jsonwebtoken");
const User = require("../models/User");
const Employer = require("../models/Employer");

const accessExpires = String(process.env.ACCESS_EXPIRES || "24h").trim();
const refreshExpires = String(process.env.REFRESH_EXPIRES || "7d").trim();
const jwtAccessSecret = () => String(process.env.JWT_ACCESS_SECRET || "").trim();
const jwtRefreshSecret = () => String(process.env.JWT_REFRESH_SECRET || "").trim();

// Sign access and refresh tokens
const signAccess = (user) => {
  const modelName = String(user.constructor.modelName || "");
  const userRole =
    user.role ||
    (modelName.toLowerCase() === "user" ? "jobseeker" : "employ");
  return jwt.sign({ id: user._id, role: userRole }, jwtAccessSecret(), {
    expiresIn: accessExpires,
  });
};

const signRefresh = (user) =>
  jwt.sign({ id: user._id }, jwtRefreshSecret(), {
    expiresIn: refreshExpires,
  });

// Persist refresh token without full document .save() (avoids 500s from legacy / invalid fields)
const setTokens = async (user) => {
  const accessToken = signAccess(user);
  const refreshToken = signRefresh(user);

  const modelName = String(user.constructor.modelName || "").toLowerCase();
  const Model = modelName === "user" ? User : Employer;
  await Model.updateOne({ _id: user._id }, { $set: { refreshToken } });

  return { accessToken, refreshToken };
};

//  Protect route — JWT validation
const protect = async (req, res, next) => {
  try {
    const authHeader = req.headers["authorization"];
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return res
        .status(401)
        .json({ status: false, msg: "Not authorized, no token" });
    }

    const token = authHeader.split(" ")[1];
    
    if (!token) {
      return res
        .status(401)
        .json({ status: false, msg: "Not authorized, token missing" });
    }

    const decoded = jwt.verify(token, jwtAccessSecret());
    req.user = decoded;
    
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ status: false, msg: "Token expired, please login again" });
    }
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ status: false, msg: "Invalid token" });
    }
    console.error("Auth error:", error.message);
    return res.status(401).json({ status: false, msg: "Not authorized" });
  }
};

//  Role-based access
const allowRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user)
      return res.status(401).json({ status: false, msg: "Not authorized" });
    if (!roles.includes(req.user.role))
      return res
        .status(403)
        .json({ status: false, msg: "Access denied: insufficient role" });

    next();
  };
};

//  NEW — Premium plan access control
const requirePremium = async (req, res, next) => {
  try {
    const user = req.user;
    // const user = await User.findById(req.user.id);

     if (!user)
      return res.status(401).json({ status: false, msg: "User not authorized" });

    // Refresh status (in case premium expired)
    if (user.premiumExpiry && new Date() > user.premiumExpiry) {
      user.isPremium = false; 
      user.premiumPlan = null;
      user.premiumActivatedOn = null;
      user.premiumExpiry = null;
      await user.save();
    }

    if (!user.isPremium) {
      return res.status(403).json({
        status: false,
        msg: "Premium plan required to access this feature",
      });
    }
    req.user = user; // attach full user for controller use

    next();
  } catch (err) {
    console.error("Premium check error:", err.message);
    res.status(500).json({ status: false, msg: "Server error" });
  }
};

module.exports = {
  setTokens,
  signAccess,
  signRefresh,
  protect,
  allowRoles,
  requirePremium, //  export new middleware
};
