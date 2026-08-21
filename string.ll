; ModuleID = 'compiler'

%class.number = type opaque
%class.ECMAScriptString = type { i8*, %class.number* }
@str_data.0 = private unnamed_addr constant [6 x i8] c"string"

define i32 @main() {
  ret i32 0
}
define void @ECMAScriptString.constructor(%class.ECMAScriptString*, i32) {
  ret void
}
