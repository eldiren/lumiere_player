import React, { useContext, useEffect } from "react";
import Loki from "lokijs";

const DatabaseStateContext = React.createContext<{
  db: Loki | null;
  dbInitialized: boolean;
  isLocal: (mid: string) => boolean;
  addLocalMedia: (mid: string, loc: string) => void;
  getLocalFilename: (mid: string) => string;
}>({
  db: null,
  dbInitialized: false,
  isLocal: (mid: string) => false,
  addLocalMedia: (mid: string, loc: string) => {},
  getLocalFilename: (mid: string) => "",
});

export const useDatabaseState = () => {
  return useContext(DatabaseStateContext);
};

export const DatabaseStateProvider: React.FC = ({ children }) => {
  const [db, setDB] = React.useState<Loki | null>(null);
  const [dbInitialized, setDbInitialized] = React.useState(false);

  useEffect(() => {
    const lokidb = new Loki("db.json", {
      autosave: true,
      autosaveInterval: 5000,
    });

    lokidb.loadDatabase({}, (err) => {
      if (err) {
        console.log(err);
      } else {
        const media = lokidb.getCollection("media");
        if (media === null) {
          lokidb.addCollection("media");
        }

        setDB(lokidb);
        setDbInitialized(true);
      }
    });
  }, []);

  const addLocalMedia = (mid: string, loc: string) => {
    const media = db?.getCollection("media");

    if (media) {
      if (loc) media.insert({ id: mid, location: loc });
      db?.saveDatabase();
    }
  };

  const isLocal = (mid: string) => {
    if (db) {
      const media = db.getCollection("media");

      const mItem = media.find({ id: mid });

      if (mItem.length > 0) return true;
    }

    return false;
  };

  const getLocalFilename = (mid: string) => {

    if (db) {
      const media = db.getCollection("media");

      const mItem = media.find({ id: mid });
      if (mItem.length > 0) return mItem[0].location;
    }

    return "";
  };

  return (
    <DatabaseStateContext.Provider
      value={{ db, dbInitialized, isLocal, addLocalMedia, getLocalFilename }}
    >
      {children}
    </DatabaseStateContext.Provider>
  );
};
