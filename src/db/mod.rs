//! 每种数据库一个模块，目录和 `deploy/sql/` 下面的脚本对应。
//!
//! 这个二进制连接 MySQL 8。建表脚本由 DBA 执行，启动时不改表结构。
//! 以后如果换数据库，在旁边加一个模块，并在 `deploy/sql/` 下加对应目录。

mod mysql;

pub use mysql::{Db, EventListQuery, PendingApp};
