-- MySQL 8 / RDS。只由 DBA 执行。运行账号可以增删改查，不能改表结构。
-- 账号要先存在。打开本文件，把库名、账号、主机换成真实值，再执行。
-- 主机写成 '127.0.0.1' 或 '10.%'。不要写 CIDR。

GRANT SELECT, INSERT, UPDATE, DELETE
  ON `pp_gateway`.*
  TO 'pp_gateway'@'127.0.0.1';
