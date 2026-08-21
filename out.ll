@str_data.2 = constant [11 x i8] c"Hello world"
declare i32 @puts(i8* %s);
define i32 @main() {
block.1:
  %1 = getelementptr [11 x i8], [11 x i8]* @str_data.2, i32 0, i32 0
  %3 = call i32 @puts(i8* %1)
  ret i32 0
}
declare i64 @__ecmascript_string_literal(i8* %data, i32 %len);
