import { File, Paths } from "expo-file-system";

export class LokiExpoAdapter {
  loadDatabase = async (dbname: string, callback: (arg0: string | null) => void) => {
    const file = new File(Paths.document, dbname);
    if (file.exists) {
      const serializedDb = file.textSync();
      callback(serializedDb);
    } else {
      callback(null);
    }
  };

  saveDatabase = async (
    dbname: string,
    serialized: string,
    callback: (arg0: Error | null) => void
  ) => {
    try {
      const file = new File(Paths.document, dbname);
      if (!file.exists) file.create();
      file.write(serialized);
      callback(null);
    } catch (error) {
      console.log(error);
      callback(new Error("An error was encountered loading " + dbname + " database."));
    }
  };

  deleteDatabase = async (dbname: string, callback: (arg0?: Error | undefined) => void) => {
    const file = new File(Paths.document, dbname);
    if (file.exists) {
      file.delete();
      callback();
    } else {
      callback(new Error("No database"));
    }
  };
}
