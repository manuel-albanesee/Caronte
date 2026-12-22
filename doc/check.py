from pathlib import Path
import tempfile, sqlite3
def must_fail(db, sql, args=()):
    try:
        db.execute(sql,args)
    except sqlite3.IntegrityError:
        return
    raise AssertionError(sql)
def check():
    with tempfile.TemporaryDirectory() as tmp:
        db=sqlite3.connect(Path(tmp)/'demo.db')
        try:
            db.executescript(Path(__file__).with_name('001-init.sql').read_text(encoding='utf8'))
            db.execute("INSERT INTO project(id,state,cap) VALUES('salice','active',5000000)")
            db.execute("INSERT INTO artifacts VALUES('plan','plan','demo','local',1,'2026-12-22T09:00:00Z')")
            for t in ('T1','T2'):
                db.execute("INSERT INTO tasks VALUES(?,'plan','write','w','ready',5,'2026-12-22T09:00:00Z',0,NULL)",(t,))
            must_fail(db,"INSERT INTO edges VALUES('T1','T1')")
            must_fail(db,"INSERT INTO edges VALUES('T2','missing')")
            db.execute("INSERT INTO edges VALUES('T2','T1')")
            db.execute("UPDATE tasks SET state='running', fence=1 WHERE id='T1'")
            must_fail(db,"UPDATE tasks SET state='running' WHERE id='T2'")
            db.execute("INSERT INTO attempts VALUES('A1','T1',1,'fake',NULL,'2026-12-22T09:01:00Z',NULL)")
            must_fail(db,"INSERT INTO attempts VALUES('A2','T1',2,'fake',NULL,'2026-12-22T09:02:00Z',NULL)")
            must_fail(db,"INSERT INTO reservations VALUES('A1',5000001,'demo','open')")
            db.execute("INSERT INTO reservations VALUES('A1',3000000,'demo','open')")
            def balance(n):
                if db.execute("SELECT balance FROM available").fetchone()!=(n,):
                    raise AssertionError('balance')
            balance(2000000)
            db.execute("INSERT INTO ledger VALUES('bill','A1',2100000,'fake',NULL)")
            db.execute("UPDATE reservations SET state='closed' WHERE attempt='A1'")
            must_fail(db,"INSERT INTO ledger VALUES('bill','A1',2100000,'fake',NULL)")
            balance(2900000)
            db.commit()
            if db.execute("PRAGMA foreign_key_check").fetchall():
                raise AssertionError('foreign keys')
        finally:
            db.close()
    print('OK - SQLite demo')
if __name__=='__main__':
    check()
