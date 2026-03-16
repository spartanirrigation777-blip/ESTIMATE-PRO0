import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import path from "path";
import { fileURLToPath } from "url";
import { randomBytes } from "crypto";
import nodemailer from "nodemailer";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const db = new Database("hardscape.db");

const generatePublicId = () => randomBytes(4).toString('hex').toUpperCase();

// Initialize Database
db.exec(`
  CREATE TABLE IF NOT EXISTS companies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER UNIQUE NOT NULL,
    company_name TEXT DEFAULT 'Hardscape Pro',
    address TEXT,
    phone TEXT,
    email TEXT,
    logo_url TEXT,
    website TEXT,
    currency TEXT DEFAULT 'USD',
    accept_checks INTEGER DEFAULT 0,
    check_payable_to TEXT,
    check_mailing_address TEXT,
    smtp_host TEXT,
    smtp_port INTEGER,
    smtp_user TEXT,
    smtp_pass TEXT,
    smtp_from TEXT,
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );

  CREATE TABLE IF NOT EXISTS materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    unit TEXT,
    cost REAL DEFAULT 0,
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );

  CREATE TABLE IF NOT EXISTS services (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT,
    rate REAL DEFAULT 0,
    image_url TEXT,
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );

  CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    role TEXT,
    code TEXT, -- Login code
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );

  -- Seed initial company and team if not exists
  INSERT OR IGNORE INTO companies (id, name) VALUES (1, 'Hardscape Pro Default');
  INSERT OR IGNORE INTO settings (company_id, company_name) VALUES (1, 'Hardscape Pro');
  
  INSERT OR IGNORE INTO teams (company_id, name, role, code) 
  SELECT 1, 'Adolfo', 'Manager', '1029'
  WHERE NOT EXISTS (SELECT 1 FROM teams WHERE name = 'Adolfo');

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    email TEXT,
    phone TEXT,
    address TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );

  CREATE TABLE IF NOT EXISTS estimates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    public_id TEXT UNIQUE NOT NULL,
    client_name TEXT NOT NULL,
    client_email TEXT,
    client_address TEXT,
    status TEXT DEFAULT 'draft',
    description TEXT,
    items TEXT, -- JSON array
    payment_schedule TEXT, -- JSON array
    subtotal REAL DEFAULT 0,
    tax_rate REAL DEFAULT 0,
    tax_amount REAL DEFAULT 0,
    total REAL DEFAULT 0,
    zip_code TEXT,
    location_code TEXT,
    show_tax INTEGER DEFAULT 1,
    design_link TEXT,
    warranty TEXT,
    notes TEXT,
    due_date TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );

  CREATE TABLE IF NOT EXISTS invoices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    public_id TEXT UNIQUE NOT NULL,
    estimate_id INTEGER,
    client_name TEXT NOT NULL,
    client_email TEXT,
    client_address TEXT,
    status TEXT DEFAULT 'draft',
    description TEXT,
    items TEXT, -- JSON array
    payment_schedule TEXT, -- JSON array
    subtotal REAL DEFAULT 0,
    tax_rate REAL DEFAULT 0,
    tax_amount REAL DEFAULT 0,
    total REAL DEFAULT 0,
    zip_code TEXT,
    location_code TEXT,
    show_tax INTEGER DEFAULT 1,
    warranty TEXT,
    notes TEXT,
    due_date TEXT,
    design_link TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (company_id) REFERENCES companies(id),
    FOREIGN KEY (estimate_id) REFERENCES estimates(id)
  );

  CREATE TABLE IF NOT EXISTS job_descriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );

  CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    type TEXT,
    resource_id TEXT,
    is_read INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (company_id) REFERENCES companies(id)
  );
`);

// Add resource_id column to notifications if it doesn't exist
try {
  db.exec("ALTER TABLE notifications ADD COLUMN resource_id TEXT");
} catch (e) {}

// Add payment_schedule column to invoices if it doesn't exist
try {
  db.exec("ALTER TABLE invoices ADD COLUMN payment_schedule TEXT");
} catch (e) {}

// Add check payment columns if they don't exist
try {
  db.exec("ALTER TABLE settings ADD COLUMN accept_checks INTEGER DEFAULT 0");
  db.exec("ALTER TABLE settings ADD COLUMN check_payable_to TEXT");
  db.exec("ALTER TABLE settings ADD COLUMN check_mailing_address TEXT");
} catch (e) {}

// Add SMTP columns if they don't exist
try {
  db.exec("ALTER TABLE settings ADD COLUMN smtp_host TEXT");
  db.exec("ALTER TABLE settings ADD COLUMN smtp_port INTEGER");
  db.exec("ALTER TABLE settings ADD COLUMN smtp_user TEXT");
  db.exec("ALTER TABLE settings ADD COLUMN smtp_pass TEXT");
  db.exec("ALTER TABLE settings ADD COLUMN smtp_from TEXT");
} catch (e) {}

// Add design_link to invoices if it doesn't exist
try {
  db.exec("ALTER TABLE invoices ADD COLUMN design_link TEXT");
} catch (e) {}

// Add client_id to estimates and invoices if it doesn't exist
try {
  db.exec("ALTER TABLE estimates ADD COLUMN client_id INTEGER");
} catch (e) {}
try {
  db.exec("ALTER TABLE estimates ADD COLUMN location_code TEXT");
} catch (e) {}
try {
  db.exec("ALTER TABLE invoices ADD COLUMN client_id INTEGER");
} catch (e) {}
try {
  db.exec("ALTER TABLE invoices ADD COLUMN location_code TEXT");
} catch (e) {}

// Create receipts table
db.exec(`
  CREATE TABLE IF NOT EXISTS receipts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    company_id INTEGER NOT NULL,
    public_id TEXT UNIQUE NOT NULL,
    invoice_id INTEGER,
    client_id INTEGER,
    amount REAL NOT NULL,
    payment_method TEXT,
    notes TEXT,
    thanks_message TEXT,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (company_id) REFERENCES companies(id),
    FOREIGN KEY (invoice_id) REFERENCES invoices(id),
    FOREIGN KEY (client_id) REFERENCES clients(id)
  )
`);

// Create user workspaces table
db.exec(`
  CREATE TABLE IF NOT EXISTS user_workspaces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER UNIQUE NOT NULL,
    content TEXT,
    last_updated DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES teams(id)
  )
`);

try {
  db.exec("ALTER TABLE estimates ADD COLUMN created_by INTEGER");
} catch (e) {}
try {
  db.exec("ALTER TABLE invoices ADD COLUMN created_by INTEGER");
} catch (e) {}
try {
  db.exec("ALTER TABLE receipts ADD COLUMN created_by INTEGER");
} catch (e) {}
try {
  db.exec("ALTER TABLE clients ADD COLUMN created_by INTEGER");
} catch (e) {}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // API Routes
  app.get("/api/settings", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const settings = db.prepare("SELECT * FROM settings WHERE company_id = ?").get(companyId);
    res.json(settings);
  });

  app.put("/api/settings", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { 
      company_name, address, phone, email, logo_url, website, currency, 
      accept_checks, check_payable_to, check_mailing_address,
      smtp_host, smtp_port, smtp_user, smtp_pass, smtp_from
    } = req.body;
    db.prepare(`
      UPDATE settings SET 
      company_name = ?, address = ?, phone = ?, email = ?, logo_url = ?, website = ?, currency = ?, 
      accept_checks = ?, check_payable_to = ?, check_mailing_address = ?,
      smtp_host = ?, smtp_port = ?, smtp_user = ?, smtp_pass = ?, smtp_from = ?
      WHERE company_id = ?
    `).run(
      company_name, address, phone, email, logo_url, website, currency, 
      accept_checks ? 1 : 0, check_payable_to, check_mailing_address,
      smtp_host, smtp_port, smtp_user, smtp_pass, smtp_from,
      companyId
    );
    res.json({ success: true });
  });

  // Materials
  app.get("/api/materials", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const materials = db.prepare("SELECT * FROM materials WHERE company_id = ?").all(companyId);
    res.json(materials);
  });

  app.post("/api/materials", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { name, unit, cost } = req.body;
    const result = db.prepare("INSERT INTO materials (company_id, name, unit, cost) VALUES (?, ?, ?, ?)").run(companyId, name, unit, cost);
    res.json({ id: result.lastInsertRowid });
  });

  app.delete("/api/materials/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    db.prepare("DELETE FROM materials WHERE id = ? AND company_id = ?").run(req.params.id, companyId);
    res.json({ success: true });
  });

  // Services
  app.get("/api/services", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const services = db.prepare("SELECT * FROM services WHERE company_id = ?").all(companyId);
    res.json(services);
  });

  app.post("/api/services", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { name, description, rate, image_url } = req.body;
    const result = db.prepare("INSERT INTO services (company_id, name, description, rate, image_url) VALUES (?, ?, ?, ?, ?)").run(companyId, name, description, rate, image_url);
    res.json({ id: result.lastInsertRowid });
  });

  app.delete("/api/services/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    db.prepare("DELETE FROM services WHERE id = ? AND company_id = ?").run(req.params.id, companyId);
    res.json({ success: true });
  });

  // Job Descriptions
  app.get("/api/job-descriptions", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const jobs = db.prepare("SELECT * FROM job_descriptions WHERE company_id = ? ORDER BY title ASC").all(companyId);
    res.json(jobs);
  });

  app.post("/api/job-descriptions", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { title, content } = req.body;
    const result = db.prepare("INSERT INTO job_descriptions (company_id, title, content) VALUES (?, ?, ?)").run(companyId, title, content);
    res.json({ id: result.lastInsertRowid });
  });

  app.delete("/api/job-descriptions/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    db.prepare("DELETE FROM job_descriptions WHERE id = ? AND company_id = ?").run(req.params.id, companyId);
    res.json({ success: true });
  });

  // Auth
  app.post("/api/workspaces", (req, res) => {
    const { company_name, manager_name, code } = req.body;
    if (!company_name || !manager_name || !code) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    try {
      const companyResult = db.prepare("INSERT INTO companies (name) VALUES (?)").run(company_name);
      const companyId = companyResult.lastInsertRowid;

      db.prepare("INSERT INTO settings (company_id, company_name) VALUES (?, ?)").run(companyId, company_name);
      
      const teamResult = db.prepare("INSERT INTO teams (company_id, name, role, code) VALUES (?, ?, ?, ?)").run(companyId, manager_name, 'Manager', code);
      
      const user = db.prepare("SELECT * FROM teams WHERE id = ?").get(teamResult.lastInsertRowid);
      res.json({ success: true, user });
    } catch (error) {
      console.error("Workspace creation error:", error);
      res.status(500).json({ error: "Failed to create workspace" });
    }
  });

  app.post("/api/login", (req, res) => {
    const { code } = req.body;
    const user = db.prepare("SELECT * FROM teams WHERE code = ?").get(code);
    if (user) {
      res.json({ success: true, user });
    } else {
      res.status(401).json({ success: false, error: "Invalid code" });
    }
  });

  // Client Portal Auth
  app.post("/api/client-portal/login", (req, res) => {
    const { estimate_id, invoice_id } = req.body;
    
    let estimate = null;
    let invoice = null;

    if (estimate_id) {
      estimate = db.prepare("SELECT * FROM estimates WHERE public_id = ?").get(estimate_id);
      if (estimate) {
        invoice = db.prepare("SELECT * FROM invoices WHERE estimate_id = ?").get(estimate.id);
      }
    } else if (invoice_id) {
      invoice = db.prepare("SELECT * FROM invoices WHERE public_id = ?").get(invoice_id);
      if (invoice && invoice.estimate_id) {
        estimate = db.prepare("SELECT * FROM estimates WHERE id = ?").get(invoice.estimate_id);
      }
    }

    if (estimate || invoice) {
      const company_id = estimate ? estimate.company_id : invoice.company_id;
      res.json({ 
        success: true, 
        company_id,
        estimate: estimate ? { 
          ...estimate, 
          items: JSON.parse(estimate.items || '[]'), 
          payment_schedule: JSON.parse(estimate.payment_schedule || '[]') 
        } : null,
        invoice: invoice ? { 
          ...invoice, 
          items: JSON.parse(invoice.items || '[]'),
          payment_schedule: JSON.parse(invoice.payment_schedule || '[]')
        } : null
      });
    } else {
      res.status(401).json({ success: false, error: "Invalid ID. Please check your Estimate or Invoice ID." });
    }
  });

  app.get("/api/public/settings/:companyId", (req, res) => {
    const settings = db.prepare("SELECT * FROM settings WHERE company_id = ?").get(req.params.companyId);
    if (!settings) return res.status(404).json({ error: "Settings not found" });
    res.json(settings);
  });

  app.put("/api/public/estimates/:id", (req, res) => {
    const { status, items, subtotal, tax_amount, total, payment_schedule, design_link } = req.body;
    db.prepare(`
      UPDATE estimates SET 
      status = ?, items = ?, subtotal = ?, tax_amount = ?, total = ?, payment_schedule = ?, design_link = ?
      WHERE id = ? OR public_id = ?
    `).run(status, JSON.stringify(items), subtotal, tax_amount, total, JSON.stringify(payment_schedule || []), design_link, req.params.id, req.params.id);
    res.json({ success: true });
  });

  app.put("/api/public/invoices/:id", (req, res) => {
    const { status, items, subtotal, tax_amount, total, payment_schedule } = req.body;
    db.prepare(`
      UPDATE invoices SET 
      status = ?, items = ?, subtotal = ?, tax_amount = ?, total = ?, payment_schedule = ?
      WHERE id = ? OR public_id = ?
    `).run(status, JSON.stringify(items), subtotal, tax_amount, total, JSON.stringify(payment_schedule || []), req.params.id, req.params.id);
    res.json({ success: true });
  });

  app.get("/api/public/receipts/:companyId", (req, res) => {
    const clientId = req.query.client_id;
    if (!clientId) return res.status(400).json({ error: "Missing client ID" });
    const receipts = db.prepare("SELECT * FROM receipts WHERE company_id = ? AND client_id = ? ORDER BY created_at DESC").all(req.params.companyId, clientId);
    res.json(receipts);
  });

  // Teams
  app.get("/api/teams", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const teams = db.prepare("SELECT id, name, role FROM teams WHERE company_id = ?").all(companyId);
    res.json(teams);
  });

  app.post("/api/teams", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { name, role, code } = req.body;
    const result = db.prepare("INSERT INTO teams (company_id, name, role, code) VALUES (?, ?, ?, ?)") .run(companyId, name, role, code || null);
    res.json({ id: result.lastInsertRowid });
  });

  app.delete("/api/teams/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    db.prepare("DELETE FROM teams WHERE id = ? AND company_id = ?").run(req.params.id, companyId);
    res.json({ success: true });
  });

  // User Workspaces
  app.get("/api/user-workspaces/:userId", (req, res) => {
    const requesterRole = req.headers['x-user-role'];
    const requesterId = req.headers['x-user-id'];
    
    if (requesterRole !== 'Manager' && requesterId !== req.params.userId) {
      return res.status(403).json({ error: "Access denied" });
    }

    const workspace = db.prepare("SELECT * FROM user_workspaces WHERE user_id = ?").get(req.params.userId);
    res.json(workspace || { user_id: req.params.userId, content: "" });
  });

  app.put("/api/user-workspaces/:userId", (req, res) => {
    const requesterRole = req.headers['x-user-role'];
    const requesterId = req.headers['x-user-id'];

    if (requesterRole !== 'Manager' && requesterId !== req.params.userId) {
      return res.status(403).json({ error: "Access denied" });
    }

    const { content } = req.body;
    const existing = db.prepare("SELECT id FROM user_workspaces WHERE user_id = ?").get(req.params.userId);
    
    if (existing) {
      db.prepare("UPDATE user_workspaces SET content = ?, last_updated = CURRENT_TIMESTAMP WHERE user_id = ?").run(content, req.params.userId);
    } else {
      db.prepare("INSERT INTO user_workspaces (user_id, content) VALUES (?, ?)").run(req.params.userId, content);
    }
    res.json({ success: true });
  });

  // Clients
  app.get("/api/clients", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userRole = req.headers['x-user-role'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    
    let query = `
      SELECT c.*, t.name as creator_name 
      FROM clients c 
      LEFT JOIN teams t ON c.created_by = t.id 
      WHERE c.company_id = ?
    `;
    let params = [companyId];
    
    if (userRole !== 'Manager' && userId) {
      query += " AND c.created_by = ?";
      params.push(userId as string);
    }
    
    query += " ORDER BY c.name ASC";
    const clients = db.prepare(query).all(...params);
    res.json(clients);
  });

  app.post("/api/clients", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { name, email, phone, address } = req.body;
    const result = db.prepare("INSERT INTO clients (company_id, name, email, phone, address, created_by) VALUES (?, ?, ?, ?, ?, ?)").run(companyId, name, email, phone, address, userId || null);
    res.json({ id: result.lastInsertRowid });
  });

  app.put("/api/clients/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { name, email, phone, address } = req.body;
    
    db.transaction(() => {
      db.prepare("UPDATE clients SET name = ?, email = ?, phone = ?, address = ? WHERE id = ? AND company_id = ?")
        .run(name, email, phone, address, req.params.id, companyId);
      
      // Synchronize estimates and invoices
      db.prepare("UPDATE estimates SET client_name = ?, client_email = ?, client_address = ? WHERE client_id = ? AND company_id = ?")
        .run(name, email, address, req.params.id, companyId);
      
      db.prepare("UPDATE invoices SET client_name = ?, client_email = ?, client_address = ? WHERE client_id = ? AND company_id = ?")
        .run(name, email, address, req.params.id, companyId);
    })();
    
    res.json({ success: true });
  });

  app.delete("/api/clients/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    db.prepare("DELETE FROM clients WHERE id = ? AND company_id = ?").run(req.params.id, companyId);
    res.json({ success: true });
  });

  // Estimates
  app.get("/api/estimates", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userRole = req.headers['x-user-role'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const clientId = req.query.client_id;
    let query = `
      SELECT e.*, t.name as creator_name 
      FROM estimates e 
      LEFT JOIN teams t ON e.created_by = t.id 
      WHERE e.company_id = ?
    `;
    let params = [companyId];
    
    if (userRole !== 'Manager' && userId) {
      query += " AND e.created_by = ?";
      params.push(userId as string);
    }
    
    if (clientId) {
      query += " AND e.client_id = ?";
      params.push(clientId as string);
    }
    query += " ORDER BY e.created_at DESC";
    const estimates = db.prepare(query).all(...params);
    res.json(estimates.map((e: any) => ({ 
      ...e, 
      items: JSON.parse(e.items || '[]'),
      payment_schedule: JSON.parse(e.payment_schedule || '[]')
    })));
  });

  app.get("/api/estimates/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const estimate = db.prepare("SELECT * FROM estimates WHERE (id = ? OR public_id = ?) AND company_id = ?").get(req.params.id, req.params.id, companyId);
    if (!estimate) return res.status(404).json({ error: "Not found" });
    res.json({ 
      ...estimate, 
      items: JSON.parse(estimate.items || '[]'),
      payment_schedule: JSON.parse(estimate.payment_schedule || '[]')
    });
  });

  app.post("/api/estimates", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { client_name, client_email, client_address, status, description, items, payment_schedule, subtotal, tax_rate, tax_amount, total, zip_code, location_code, show_tax, warranty, notes, due_date, design_link, client_id } = req.body;
    const public_id = `EST-${generatePublicId()}`;
    const result = db.prepare(`
      INSERT INTO estimates (company_id, public_id, client_name, client_email, client_address, status, description, items, payment_schedule, subtotal, tax_rate, tax_amount, total, zip_code, location_code, show_tax, warranty, notes, due_date, design_link, client_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(companyId, public_id, client_name, client_email, client_address, status || 'draft', description, JSON.stringify(items), JSON.stringify(payment_schedule || []), subtotal || 0, tax_rate || 0, tax_amount || 0, total, zip_code, location_code, show_tax ? 1 : 0, warranty, notes, due_date, design_link, client_id, userId || null);
    res.json({ id: result.lastInsertRowid, public_id });
  });

  app.put("/api/estimates/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { client_name, client_email, client_address, status, description, items, payment_schedule, subtotal, tax_rate, tax_amount, total, zip_code, location_code, show_tax, warranty, notes, due_date, design_link, client_id } = req.body;
    db.prepare(`
      UPDATE estimates SET 
      client_name = ?, client_email = ?, client_address = ?, status = ?, description = ?, items = ?, payment_schedule = ?, subtotal = ?, tax_rate = ?, tax_amount = ?, total = ?, zip_code = ?, location_code = ?, show_tax = ?, warranty = ?, notes = ?, due_date = ?, design_link = ?, client_id = ?
      WHERE (id = ? OR public_id = ?) AND company_id = ?
    `).run(client_name, client_email, client_address, status, description, JSON.stringify(items), JSON.stringify(payment_schedule || []), subtotal || 0, tax_rate || 0, tax_amount || 0, total, zip_code, location_code, show_tax ? 1 : 0, warranty, notes, due_date, design_link, client_id, req.params.id, req.params.id, companyId);
    res.json({ success: true });
  });

  // Invoices
  app.get("/api/invoices", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userRole = req.headers['x-user-role'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const clientId = req.query.client_id;
    let query = `
      SELECT i.*, t.name as creator_name 
      FROM invoices i 
      LEFT JOIN teams t ON i.created_by = t.id 
      WHERE i.company_id = ?
    `;
    let params = [companyId];
    
    if (userRole !== 'Manager' && userId) {
      query += " AND i.created_by = ?";
      params.push(userId as string);
    }
    
    if (clientId) {
      query += " AND i.client_id = ?";
      params.push(clientId as string);
    }
    query += " ORDER BY i.created_at DESC";
    const invoices = db.prepare(query).all(...params);
    res.json(invoices.map((i: any) => ({ 
      ...i, 
      items: JSON.parse(i.items || '[]'),
      payment_schedule: JSON.parse(i.payment_schedule || '[]')
    })));
  });

  app.get("/api/invoices/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const invoice = db.prepare("SELECT * FROM invoices WHERE (id = ? OR public_id = ?) AND company_id = ?").get(req.params.id, req.params.id, companyId);
    if (!invoice) return res.status(404).json({ error: "Not found" });
    res.json({ 
      ...invoice, 
      items: JSON.parse(invoice.items || '[]'),
      payment_schedule: JSON.parse(invoice.payment_schedule || '[]')
    });
  });

  app.post("/api/invoices", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { estimate_id, client_name, client_email, client_address, status, description, items, payment_schedule, subtotal, tax_rate, tax_amount, total, zip_code, location_code, show_tax, warranty, notes, due_date, design_link, client_id } = req.body;
    const public_id = `INV-${generatePublicId()}`;
    const result = db.prepare(`
      INSERT INTO invoices (company_id, public_id, estimate_id, client_name, client_email, client_address, status, description, items, payment_schedule, subtotal, tax_rate, tax_amount, total, zip_code, location_code, show_tax, warranty, notes, due_date, design_link, client_id, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(companyId, public_id, estimate_id, client_name, client_email, client_address, status || 'draft', description, JSON.stringify(items), JSON.stringify(payment_schedule || []), subtotal || 0, tax_rate || 0, tax_amount || 0, total, zip_code, location_code, show_tax ? 1 : 0, warranty, notes, due_date, design_link, client_id, userId || null);
    res.json({ id: result.lastInsertRowid, public_id });
  });

  app.put("/api/invoices/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { client_name, client_email, client_address, status, description, items, payment_schedule, subtotal, tax_rate, tax_amount, total, zip_code, location_code, show_tax, warranty, notes, due_date, design_link, client_id } = req.body;
    db.prepare(`
      UPDATE invoices SET 
      client_name = ?, client_email = ?, client_address = ?, status = ?, description = ?, items = ?, payment_schedule = ?, subtotal = ?, tax_rate = ?, tax_amount = ?, total = ?, zip_code = ?, location_code = ?, show_tax = ?, warranty = ?, notes = ?, due_date = ?, design_link = ?, client_id = ?
      WHERE (id = ? OR public_id = ?) AND company_id = ?
    `).run(client_name, client_email, client_address, status, description, JSON.stringify(items), JSON.stringify(payment_schedule || []), subtotal || 0, tax_rate || 0, tax_amount || 0, total, zip_code, location_code, show_tax ? 1 : 0, warranty, notes, due_date, design_link, client_id, req.params.id, req.params.id, companyId);
    res.json({ success: true });
  });

  // Notifications
  app.get("/api/notifications", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const notifications = db.prepare("SELECT * FROM notifications WHERE company_id = ? ORDER BY created_at DESC LIMIT 50").all(companyId);
    res.json(notifications);
  });

  app.post("/api/notifications", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { title, message, type, resource_id } = req.body;
    const result = db.prepare("INSERT INTO notifications (company_id, title, message, type, resource_id) VALUES (?, ?, ?, ?, ?)").run(companyId, title, message, type, resource_id);
    res.json({ id: result.lastInsertRowid });
  });

  app.put("/api/notifications/:id/read", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    db.prepare("UPDATE notifications SET is_read = 1 WHERE id = ? AND company_id = ?").run(req.params.id, companyId);
    res.json({ success: true });
  });

  app.post("/api/public/notifications", async (req, res) => {
    const { company_id, title, message, type, resource_id } = req.body;
    if (!company_id) return res.status(400).json({ error: "Missing company ID" });
    const result = db.prepare("INSERT INTO notifications (company_id, title, message, type, resource_id) VALUES (?, ?, ?, ?, ?)").run(company_id, title, message, type, resource_id);
    
    // Attempt to send email notification
    try {
      const settings = db.prepare("SELECT * FROM settings WHERE company_id = ?").get(company_id);
      if (settings && settings.email && settings.smtp_host && settings.smtp_user && settings.smtp_pass) {
        const transporter = nodemailer.createTransport({
          host: settings.smtp_host,
          port: settings.smtp_port || 587,
          secure: settings.smtp_port === 465,
          auth: {
            user: settings.smtp_user,
            pass: settings.smtp_pass,
          },
        });

        await transporter.sendMail({
          from: settings.smtp_from || settings.email,
          to: settings.email,
          subject: `[${settings.company_name}] ${title}`,
          text: message,
          html: `
            <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
              <h2 style="color: #10b981;">${title}</h2>
              <p style="font-size: 16px; color: #374151;">${message}</p>
              <div style="margin-top: 30px; padding-top: 20px; border-top: 1px solid #eee; color: #9ca3af; font-size: 12px;">
                This is an automated notification from ${settings.company_name}.
              </div>
            </div>
          `,
        });
        console.log(`Email notification sent to ${settings.email}`);
      } else {
        console.log("Email notification skipped: SMTP settings or recipient email not configured.");
      }
    } catch (error) {
      console.error("Failed to send email notification:", error);
    }

    res.json({ id: result.lastInsertRowid });
  });

  app.post("/api/settings/test-email", async (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    
    const { smtp_host, smtp_port, smtp_user, smtp_pass, smtp_from, email, company_name } = req.body;
    
    try {
      const transporter = nodemailer.createTransport({
        host: smtp_host,
        port: smtp_port || 587,
        secure: smtp_port === 465,
        auth: {
          user: smtp_user,
          pass: smtp_pass,
        },
      });

      await transporter.sendMail({
        from: smtp_from || email,
        to: email,
        subject: `[${company_name}] Test Notification`,
        text: "This is a test email to verify your SMTP settings.",
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
            <h2 style="color: #10b981;">Test Successful!</h2>
            <p style="font-size: 16px; color: #374151;">Your SMTP settings are correctly configured. You will now receive email notifications for client actions.</p>
          </div>
        `,
      });
      res.json({ success: true });
    } catch (error: any) {
      console.error("Test email failed:", error);
      res.status(500).json({ error: error.message || "Failed to send test email" });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  // Receipts
  app.get("/api/receipts", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userRole = req.headers['x-user-role'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const clientId = req.query.client_id;
    let query = `
      SELECT r.*, t.name as creator_name 
      FROM receipts r 
      LEFT JOIN teams t ON r.created_by = t.id 
      WHERE r.company_id = ?
    `;
    let params = [companyId];
    
    if (userRole !== 'Manager' && userId) {
      query += " AND r.created_by = ?";
      params.push(userId as string);
    }
    
    if (clientId) {
      query += " AND r.client_id = ?";
      params.push(clientId as string);
    }
    const receipts = db.prepare(query).all(...params);
    res.json(receipts);
  });

  app.post("/api/receipts", (req, res) => {
    const companyId = req.headers['x-company-id'];
    const userId = req.headers['x-user-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { invoice_id, client_id, amount, payment_method, notes, thanks_message } = req.body;
    const public_id = `RCP-${generatePublicId()}`;
    const result = db.prepare(`
      INSERT INTO receipts (company_id, public_id, invoice_id, client_id, amount, payment_method, notes, thanks_message, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(companyId, public_id, invoice_id, client_id, amount, payment_method, notes, thanks_message || 'Thank you for your business!', userId || null);
    res.json({ id: result.lastInsertRowid, public_id });
  });

  app.put("/api/receipts/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    const { amount, payment_method, notes, thanks_message } = req.body;
    db.prepare(`
      UPDATE receipts SET 
      amount = ?, payment_method = ?, notes = ?, thanks_message = ?
      WHERE id = ? AND company_id = ?
    `).run(amount, payment_method, notes, thanks_message, req.params.id, companyId);
    res.json({ success: true });
  });

  app.delete("/api/receipts/:id", (req, res) => {
    const companyId = req.headers['x-company-id'];
    if (!companyId) return res.status(400).json({ error: "Missing company ID" });
    db.prepare("DELETE FROM receipts WHERE id = ? AND company_id = ?").run(req.params.id, companyId);
    res.json({ success: true });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
