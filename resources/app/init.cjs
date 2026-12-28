'use strict'
const {DatabaseSync}=require('node:sqlite'),p=require('path'),fs=require('fs')
const dest=p.join(process.argv[2],'馆藏元数据.sqlite')
if(fs.existsSync(dest))throw Error('已存在')
const db=new DatabaseSync(dest)
db.exec(`begin;
create table library(version integer primary key,title text,volume text);
insert into library values(1,'万象藏馆',null);
create table folders(id integer primary key,pid integer,name text,born integer,desc text,color integer,is_recycle integer,hide integer);
insert into folders values(1,0,'漫画',0,'',0,0,0);
create table files(id integer primary key,pid integer,name text,born integer,file_size integer,md5 text,tid integer,mtime integer);
create table images(file_id integer primary key,w integer,h integer,colors text,is_recycle integer,thumb_tid integer);
create table tags(id integer primary key,pid integer,name text);
insert into tags values(1,0,'漫画'),(2,1,'Finished'),(3,1,'未看完');
create table file_tags(id integer primary key,file_id integer,tag_id integer);
create table folder_tags(id integer primary key,folder_id integer,tag_id integer);
create table details(id integer primary key,file_id integer,note text,score integer);
create table special(fid integer primary key,at integer,small blob,large blob);
commit;`)
db.close()