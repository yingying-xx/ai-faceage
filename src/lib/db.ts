export interface UserRecord {
  id: string;
  phone: string;
  realAge: number;
  detectedAge?: number;
  createdAt: string;
  analysisResult?: unknown;
}

// 内存存储 + 文件存储双保险
// Vercel环境用内存（每次cold start会丢失，生产应接入真实DB）
// 本地开发用文件
const memoryStore: UserRecord[] = [];

export async function saveUser(record: UserRecord): Promise<void> {
  memoryStore.push(record);
  
  // 本地开发时也写文件
  if (process.env.NODE_ENV === "development") {
    try {
      const fs = await import("fs");
      const path = await import("path");
      const dir = path.join(process.cwd(), "data");
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const dbPath = path.join(dir, "users.json");
      let users: UserRecord[] = [];
      if (fs.existsSync(dbPath)) {
        users = JSON.parse(fs.readFileSync(dbPath, "utf-8"));
      }
      users.push(record);
      fs.writeFileSync(dbPath, JSON.stringify(users, null, 2), "utf-8");
    } catch (e) {
      console.error("文件存储失败:", e);
    }
  }
  
  console.log(`[用户记录] ${record.phone} | 真实年龄:${record.realAge} | 检测年龄:${record.detectedAge} | ${record.createdAt}`);
}

export function getUsers(): UserRecord[] {
  return memoryStore;
}
