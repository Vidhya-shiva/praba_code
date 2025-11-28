// server.js - Universal Backend for All Platforms
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import connectDB from "./config/db.js";
import { initializeTwilio } from "./config/authConfig.js";
import { validateRazorpayConfig } from "./config/razorpay.js";

// Routes
import authRoutes from "./routes/auth.js";
import bannerRoutes from "./routes/bannerRoutes.js";
import quoteRoutes from "./routes/quoteRoutes.js";
import navRoutes from "./routes/navRoutes.js";
import collectionRoutes from "./routes/collectionRoutes.js";
import productRoutes from "./routes/productRoutes.js";
import searchRoutes from "./routes/searchRoutes.js";
import bestSellingRoutes from "./routes/bestSellingRoutes.js";
import instructionRoutes from "./routes/instructionRoutes.js";
import mediaRoutes from "./routes/mediaRoutes.js";
import timingBannerRoutes from "./routes/timingBannerRoutes.js";
import wishlistRoutes from "./routes/wishlistRoutes.js";
import cartRoutes from "./routes/cartRoutes.js";
import addressRoutes from "./routes/addressRoutes.js";
import profileRoutes from "./routes/profileRoutes.js";
import orderRoutes from "./routes/orderRoutes.js";

dotenv.config();

const app = express();

// Body parser with increased limit
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ extended: true, limit: "10mb" }));

app.use((req, res, next) => {
  const origin = req.headers.origin;
  
  // Allow all origins or specific ones
  if (origin) {
    res.header('Access-Control-Allow-Origin', origin);
  } else {
    res.header('Access-Control-Allow-Origin', '*');
  }
  
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH');
  res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, x-user-id');
  
  // Handle preflight
  if (req.method === 'OPTIONS') {
    return res.sendStatus(200);
  }
  
  next();
});

app.use(cors({
  origin: true,
  credentials: true
}));


let servicesInitialized = false;

const initializeServices = async () => {
  if (servicesInitialized) return;
  
  try {
    console.log('🔧 Initializing services...');
    
    // Connect to MongoDB
    await connectDB();
    console.log('✅ MongoDB connected');
    
    // Initialize Twilio
    initializeTwilio();
    console.log('✅ Twilio initialized');
    
    // Validate Razorpay
    validateRazorpayConfig();
    console.log('✅ Razorpay validated');
    
    servicesInitialized = true;
    console.log('✅ All services initialized successfully');
  } catch (error) {
    console.error('❌ Service initialization failed:', error);
    throw error;
  }
};

// Initialize services on startup
initializeServices().catch(err => {
  console.error('Failed to initialize services:', err);
});


app.get('/', (req, res) => {
  res.json({
    status: 'ok',
    message: 'Paraba Tex API is running',
    platform: process.env.PLATFORM || 'Unknown',
    timestamp: new Date().toISOString()
  });
});

app.get('/health', (req, res) => {
  res.json({
    status: 'healthy',
    services: {
      database: servicesInitialized,
      twilio: servicesInitialized,
      razorpay: servicesInitialized
    }
  });
});


app.use("/api/auth", authRoutes);
app.use("/api/banners", bannerRoutes);
app.use("/api/quotes", quoteRoutes);
app.use("/api/navbar", navRoutes);
app.use("/api/collections", collectionRoutes);
app.use("/api/products", productRoutes);
app.use("/api/search", searchRoutes);
app.use("/api/bestselling", bestSellingRoutes);
app.use("/api/instructions", instructionRoutes);
app.use("/api/media", mediaRoutes);
app.use("/api/timing-banner", timingBannerRoutes);
app.use("/api/wishlist", wishlistRoutes);
app.use("/api/profile", profileRoutes);
app.use("/api/cart", cartRoutes);
app.use("/api/address", addressRoutes);
app.use("/api/orders", orderRoutes);

app.use((err, req, res, next) => {
  console.error('Error:', err);
  res.status(500).json({
    error: 'Internal server error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

// 404 Handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    path: req.path
  });
});


const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📍 Environment: ${process.env.NODE_ENV || 'development'}`);
  console.log(`🌐 Platform: ${process.env.PLATFORM || 'Local'}`);
});

export default app;